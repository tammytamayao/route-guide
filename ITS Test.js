// Initialize the Leaflet map

let map = L.map('map',{
    center:[16.453899466014356, 120.57954571810649],
    zoom: 14.3,
    zoomControl : false,
});

// Add OpenStreetMap basemap and Geocoder (Location Search)
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

// TO DO LIST:----------------------------------------------------------------------------------------------------------------------------------------
// 1. Edit Geocoder Settings: Temporarily marks it with callout. Gives user option to make it the starting point or end point (Menu Button?)
// 2. Live location and direction. Should cause updates after every known node is driven through => Unmarks driven path, reduces the travel time and distance.
// 3. Change Map Markers into color green.
// 4. Give Directional instructions, maybe street names and turn left/right/straight with a collapsable menu/form.
// 5. Segment Travel Time not correct.
// 6. Segment Distance should be in KM when greater than 1000m.
// 7. Callout or New Box that shows total distance and travel time.
// ---------------------------------------------------------------------------------------------------------------------------------------------------

// Geocoder Settings
const geocoder = L.Control.geocoder({
    defaultMarkGeocode:false,
    position: 'topleft',
    fullWidth: true,
    placeholder: 'Search for a place here'})
    .on('markgeocode', function(e) {
        const latlng = e.geocode.center;
        map.setView(latlng, 18);
      })
      .addTo(map);

setTimeout(() => {
    const container = geocoder._container;
  
    // Add the 'leaflet-control-geocoder-expanded' class to expand it
    container.classList.add('leaflet-control-geocoder-expanded');
  
    // Prevent it from collapsing later 
    //geocoder._collapse = function () {};
  }, 100);

let roadData;
let graph = {};
let markers = [];
//let knownNodes= [];
let routeLayer;
let roadmapLayer;
let hasCentered = false; // Flag to track if CenterBounds was called

// Load road network from GeoJSON
fetch("Road_05132025_PeakMorning.geojson")
    .then(response => response.json())
    .then(data => {
        roadData = data;
        createGraph(data); // Convert road data to graph

        // Display road network on the map
        roadmapLayer = L.geoJSON(data, { style: { color: "green", weight: 1.5 } }).addTo(map);

    });


// Convert GeoJSON road data into a graph structure
function createGraph(geojson) {
    geojson.features.forEach(feature => {
        const multiLineCoords = feature.geometry.coordinates;
        const totalTravelTime = feature.properties.TIMAU || 1;

        // Flatten MultiLineString into one list of coordinates
        const coords = [].concat(...multiLineCoords);

        // Compute total length of all segments
        let totalLength = 0;
        let segmentLengths = [];

        for (let i = 0; i < coords.length - 1; i++) {
            const [lng1, lat1] = coords[i];
            const [lng2, lat2] = coords[i + 1];
            const length = Math.hypot(lat2 - lat1, lng2 - lng1);
            segmentLengths.push(length);
            totalLength += length;
        }

        // Assign only forward-direction edges (one-way assumption)
        for (let i = 0; i < coords.length - 1; i++) {
            const start = coords[i].join(",");
            const end = coords[i + 1].join(",");
            const time = (segmentLengths[i] / totalLength) * totalTravelTime;

            if (!graph[start]) graph[start] = {};
            graph[start][end] = time;
        }
    });

    console.log("Sample one-way graph entry:", Object.entries(graph)[0]);
}


// Handle map clicks to select start and end points
map.on("click", function (e) {
    
    if (markers.length < 2) {
        let marker = L.marker(e.latlng).addTo(map);
        markers.push(marker);

        if (markers.length === 2) {
            findRoute();
        }
    } else {
        resetRoute();
    }
});

// Dijkstra's Algorithm for shortest path
function dijkstra(graph, start, end) {
    let distances = {}, previous = {}, queue = new PriorityQueue();

    Object.keys(graph).forEach(node => {
        distances[node] = Infinity;
        previous[node] = null;
    });

    distances[start] = 0;
    queue.enqueue(start, 0);

    while (!queue.isEmpty()) {
        let { node } = queue.dequeue();
        if (node === end) break;

        for (let neighbor in graph[node]) {
            let newDist = distances[node] + graph[node][neighbor];

            if (newDist < distances[neighbor]) {
                distances[neighbor] = newDist;
                previous[neighbor] = node;
                queue.enqueue(neighbor, newDist);
            }
        }
    }
    //console.log("Path:", reconstructPath);
    return reconstructPath(previous, start, end);
}

// Reconstruct path from previous nodes
function reconstructPath(previous, start, end) {
    let path = [];
    let current = end;

    while (current) {
        path.unshift(current);
        current = previous[current];
    }
    return path.length > 1 ? path : null;
}

// Priority Queue for Dijkstra
class PriorityQueue {
    constructor() { this.queue = []; }
    enqueue(node, priority) {
        this.queue.push({ node, priority });
        this.queue.sort((a, b) => a.priority - b.priority);
    }
    dequeue() { return this.queue.shift(); }
    isEmpty() { return this.queue.length === 0; }
}


// Find the nearest road node to a clicked location
function findNearestNode(latlng) {
    let closestNode = null;
    let minDist = Infinity;
    let lat = latlng.lat, lng = latlng.lng;

    // Loop through each feature (key = flat coords string)
    Object.keys(graph).forEach(key => {
        // Split the string into numbers
        let coords = key.split(",").map(Number);

        // Walk through [lng, lat] pairs
        for (let i = 0; i < coords.length; i += 2) {
            let nodeLng = coords[i];
            let nodeLat = coords[i + 1];

            let dist = Math.hypot(lat - nodeLat, lng - nodeLng);
            if (dist < minDist) {
                minDist = dist;
                closestNode = `${nodeLng},${nodeLat}`;
            }
        }
    });
    //console.log(closestNode);
    return closestNode;
}

// Find and draw the shortest route
function findRoute() {
    const startNode = findNearestNode(markers[0].getLatLng());
    const endNode = findNearestNode(markers[1].getLatLng());

    //console.log("start node " + startNode);
    //console.log("end node " + endNode);

    const path = (startNode && endNode) ? dijkstra(graph, startNode, endNode) : null;
    
    //console.log("Route path:", path);

    if (!startNode || !endNode || !path) {
        alert(!startNode || !endNode ? "Could not find a valid route." : "No valid path found.");
    } else {
        const routeCoords = path.map(node => node.split(",").map(Number).reverse());

        if (routeLayer) map.removeLayer(routeLayer);
        //console.log(routeCoords);

        if (routeCoords.length > 0) {
            const bounds = L.latLngBounds(routeCoords);
            map.fitBounds(bounds);
        }

     
        // Calculate total travel time
        let totalTravelTime = 0;
        let totalPathLength = 0;

        // Calculate the total length of the path
        for (let i = 0; i < path.length - 1; i++) {
            let currentNode = path[i];
            let nextNode = path[i + 1];

            // Get the coordinates for the current and next nodes
            let [lng1, lat1] = currentNode.split(",").map(Number);
            let [lng2, lat2] = nextNode.split(",").map(Number);

            // Approximate conversion factors
            const latFactor = 111320; // meters per degree latitude
            const lngFactor = 40075000 * Math.cos((lat1 + lat2) * 0.5 * Math.PI / 180) / 360; // meters per degree longitude at average latitude

            // Differences in degrees
            const dLat = lat2 - lat1;
            const dLng = lng2 - lng1;

            // Convert differences to meters
            const dLatMeters = dLat * latFactor;
            const dLngMeters = dLng * lngFactor;

            // Euclidean distance in meters
            let distance = Math.hypot(dLatMeters, dLngMeters);
            totalPathLength += distance;

            // If the edge exists, add its travel time
            if (graph[currentNode] && graph[currentNode][nextNode]) {
                totalTravelTime += graph[currentNode][nextNode];
            }
        }

        console.log("Total path length:", totalPathLength);
        console.log("Total travel time before portioning:", totalTravelTime);

        // Now, we distribute the travel time proportionally
        let totalSegmentTravelTime = 0;

        for (let i = 0; i < path.length - 1; i++) {
            let currentNode = path[i];
            let nextNode = path[i + 1];

            // Get the coordinates for the current and next nodes
            let [lng1, lat1] = currentNode.split(",").map(Number);
            let [lng2, lat2] = nextNode.split(",").map(Number);

            // Approximate conversion factors
            const latFactor = 111320; // meters per degree latitude
            const lngFactor = 40075000 * Math.cos((lat1 + lat2) * 0.5 * Math.PI / 180) / 360; // meters per degree longitude at average latitude

            // Differences in degrees
            const dLat = lat2 - lat1;
            const dLng = lng2 - lng1;

            // Convert differences to meters
            const dLatMeters = dLat * latFactor;
            const dLngMeters = dLng * lngFactor;

            // Euclidean distance in meters
            let distance = Math.hypot(dLatMeters, dLngMeters);
            totalPathLength += distance;

            // Portion the total travel time based on the segment length
            let segmentTravelTime = (distance / totalPathLength) * totalTravelTime;

            totalSegmentTravelTime += segmentTravelTime;

            //console.log(`Segment from ${currentNode} to ${nextNode}:`);
            //console.log(`Distance: ${distance}, Portion of total time: ${segmentTravelTime}`);
        }

        console.log("Total travel time after portioning:", totalSegmentTravelTime);


        // Remove existing route if any
        if (routeLayer) map.removeLayer(routeLayer);
        routeLayer = L.polyline(routeCoords, { color: "red", weight: 5, }).addTo(map);
        
        //console.log("Route layer:", routeLayer);

    }
}
// Logo function to redirect to FB Page
function confirmRedirect() {
    const confirmed = confirm("This will redirect you to the E-Asia Facebook page. Do you want to proceed?");
    if (confirmed) {
      window.location.href = "https://www.facebook.com/profile.php?id=100090824661398"; // Goes to E-asia FB Page
    }
  }

let centerButtonValue = 0; 

function centerButton(){
   console.log ("Center Button Value = ", centerButtonValue);

    if (centerButtonValue === 0 && roadmapLayer) {
        map.fitBounds(roadmapLayer.getBounds());
        centerButtonValue = 1;
    }
    else if (centerButtonValue==1) {
        map.setView([16.453899466014356, 120.57954571810649], 14.3)
        centerButtonValue = 2;
    }
    else if (centerButtonValue==2) {
        CenterBounds(marker, circle);
        centerButtonValue = 0;
    }
   
}
  
// Reset markers and route
function resetRoute() {
    markers.forEach(marker => map.removeLayer(marker));
    markers = [];
    if (routeLayer) map.removeLayer(routeLayer);
}

// Live Location 
var marker, circle;
var firedAlready = false;

        setInterval(() => {
            navigator.geolocation.getCurrentPosition(getPosition);
        }, 100);

        navigator.geolocation.watchPosition(
            function (position) {
                if (!firedAlready) {
                    firedAlready = false;
                }
            },
            function (error) {
                if (error.code == error.PERMISSION_DENIED) {
                    alert("Location access denied, program may not work properly.");
                }
            }
        );


function CenterBounds(marker, circle) {
    var featureGroup = L.featureGroup([marker, circle]);
        map.fitBounds(featureGroup.getBounds(), {
        zoom: 18,
    });
}

function getPosition(position) {
    var lat = position.coords.latitude;
    var lng = position.coords.longitude;
    var accuracy = position.coords.accuracy;
    let heading = position.coords.heading;

    if (marker) {
        map.removeLayer(marker);
    }
    if (circle) {
        map.removeLayer(circle);
    }

    // Create custom marker icon
    var iconMe = L.icon({
        iconUrl: 'ITS Map Arrow.png',
        iconSize: [40, 40],
        iconAnchor: [20, 20],
        className: 'iconMes'
    });

    // Add a rotated marker
    marker = L.marker([lat, lng], {
        icon: iconMe,
        rotationAngle: heading || 0
    }).addTo(map);

    // Add the accuracy circle
    circle = L.circle([lat, lng], { radius: 0 }).addTo(map);

    // Only center the map the first time
    if (!hasCentered) {
        CenterBounds(marker, circle);
        hasCentered = true;
    }

    console.log(
        "Your coordinates are: Lat: " +
        lat +
        " Long: " +
        lng +
        " Accuracy: " +
        accuracy +
        " Heading: " +
        (heading || "unknown")
    );
}

//setInterval(() => {
//    getPosition(position);
//}, 500);