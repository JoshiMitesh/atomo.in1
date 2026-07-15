const solutions = [
  {
    slug: "manufacturing",
    name: "Manufacturing",
    headline: "Real-Time Intelligence on the Factory Floor.",
    challenge:
      "Manufacturing environments require immediate decisions without sending every camera stream and sensor event to the cloud.",
    cloudLimitation:
      "Cloud-only architectures introduce latency, bandwidth costs and operational fragility when connectivity is interrupted on active production lines.",
    capabilities: [
      "Local machine vision and quality inspection",
      "Worker safety monitoring and PPE detection",
      "Equipment and sensor integration via industrial I/O",
      "Multi-model AI processing at the edge",
    ],
    useCases: [
      "Quality inspection",
      "Machine vision",
      "Worker safety",
      "Equipment monitoring",
      "Process visibility",
      "Predictive intelligence",
    ],
    outcomes: [
      "Faster response to production anomalies",
      "Reduced bandwidth dependency",
      "Stronger operational control on the line",
      "Lower cost per inspection at scale",
    ],
    metrics: [
      { value: "<50ms", label: "Local inference latency" },
      { value: "24/7", label: "Line-side operation" },
      { value: "On-prem", label: "Production data stays local" },
    ],
    deploymentHighlights: [
      "Connect cameras and PLCs without replacing existing line infrastructure",
      "Run multiple vision models on a single edge node per production zone",
      "Push alerts to MES, SCADA or custom dashboards in real time",
      "Scale from one line to multi-factory deployments via Atomic Center",
    ],
    deploymentSteps: [
      { title: "Connect", text: "Attach cameras and industrial I/O to Atomo edge hardware on the line." },
      { title: "Deploy", text: "Load vision and safety models through ASNN SDK and AtomicOS." },
      { title: "Operate", text: "Monitor quality, safety and equipment events locally with fleet management." },
    ],
    products: ["electron"],
    platformLayers: ["Edge Hardware", "AtomicOS", "ASNN SDK", "Atomic Center"],
    image: "/assets/solutions/heroes/solution-hero-manufacturing.webp",
    seoTitle: "Manufacturing Edge AI | Atomo",
    seoDescription:
      "Deploy real-time edge AI for manufacturing with local machine vision, safety monitoring and industrial integration.",
  },
  {
    slug: "smart-cities",
    name: "Smart Cities",
    headline: "Local Intelligence for Urban Systems.",
    challenge:
      "Cities generate vast volumes of video and sensor data that cannot efficiently or privately be processed entirely in distant cloud infrastructure.",
    cloudLimitation:
      "Continuous transmission of high-volume camera feeds creates bandwidth strain, privacy concerns and delayed response for public safety events.",
    capabilities: [
      "Local camera processing and event detection",
      "Traffic and crowd intelligence",
      "Fire and smoke detection",
      "Infrastructure monitoring with edge alerts",
    ],
    useCases: [
      "Public safety",
      "Traffic intelligence",
      "Crowd monitoring",
      "Fire and smoke detection",
      "Infrastructure monitoring",
      "Emergency response support",
    ],
    outcomes: [
      "Faster incident response",
      "Reduced raw video transmission",
      "Privacy-conscious local processing",
      "Scalable intelligence across city zones",
    ],
    metrics: [
      { value: "1000+", label: "Cameras per city zone" },
      { value: "Local", label: "Event detection on-site" },
      { value: "GDPR-ready", label: "Privacy by architecture" },
    ],
    deploymentHighlights: [
      "Process camera feeds at intersections, transit hubs and public spaces",
      "Detect incidents locally and send only alerts, not full video streams",
      "Integrate with city operations centers and emergency dispatch systems",
      "Deploy across districts with centralized fleet management",
    ],
    deploymentSteps: [
      { title: "Survey", text: "Map camera locations, connectivity and priority public-safety zones." },
      { title: "Deploy", text: "Install edge nodes for traffic, crowd and infrastructure intelligence." },
      { title: "Integrate", text: "Route local alerts to city operations and emergency response workflows." },
    ],
    products: ["electron", "proton"],
    platformLayers: ["Edge Hardware", "AtomicOS", "ASNN SDK", "Atomic Center"],
    image: "/assets/solutions/heroes/solution-hero-smart-cities.webp",
    seoTitle: "Smart City Edge AI | Atomo",
    seoDescription:
      "Enable local AI processing for smart cities with edge intelligence for safety, traffic and infrastructure monitoring.",
  },
  {
    slug: "construction",
    name: "Construction",
    headline: "Site Intelligence Where Projects Happen.",
    challenge:
      "Construction sites are dynamic, often disconnected environments where safety, access control and progress visibility require immediate local decisions.",
    cloudLimitation:
      "Intermittent connectivity and high camera volume make cloud-only monitoring unreliable and slow for time-sensitive site events.",
    capabilities: [
      "Worker safety and PPE detection",
      "Access control and perimeter monitoring",
      "Progress and material movement visibility",
      "Centralized alerts from distributed edge devices",
    ],
    useCases: [
      "PPE detection",
      "Authorized access monitoring",
      "Vehicle and goods movement",
      "Fire and smoke detection",
      "Progress monitoring",
      "Centralized project alerts",
    ],
    outcomes: [
      "Improved site safety response",
      "Better project visibility",
      "Operation during limited connectivity",
      "Centralized alerts across active project sites",
    ],
    metrics: [
      { value: "Offline", label: "Works without cloud" },
      { value: "Multi-site", label: "Project-wide visibility" },
      { value: "Real-time", label: "Safety event detection" },
    ],
    deploymentHighlights: [
      "Monitor PPE compliance and restricted zones across active work areas",
      "Track vehicle, material and personnel movement between site zones",
      "Receive fire, smoke and safety alerts even with intermittent connectivity",
      "Aggregate alerts from multiple sites into a single project dashboard",
    ],
    deploymentSteps: [
      { title: "Install", text: "Place edge devices at gates, perimeters and high-risk work zones." },
      { title: "Configure", text: "Set safety rules, access zones and alert thresholds per site." },
      { title: "Monitor", text: "Track safety events and project progress from a central command view." },
    ],
    products: ["electron", "proton"],
    platformLayers: ["Edge Hardware", "AtomicOS", "ASNN SDK", "Atomic Center"],
    image: "/assets/solutions/heroes/solution-hero-construction.webp",
    seoTitle: "Construction Edge AI | Atomo",
    seoDescription:
      "Deploy edge AI for construction sites with safety monitoring, access intelligence and project visibility.",
  },
  {
    slug: "critical-infrastructure",
    name: "Critical Infrastructure",
    headline: "Resilient Intelligence for Essential Systems.",
    challenge:
      "Critical infrastructure must continue operating and making decisions even when cloud connectivity is degraded or unavailable.",
    cloudLimitation:
      "Dependence on remote processing creates single points of failure for systems that cannot tolerate delayed or interrupted intelligence.",
    capabilities: [
      "Continuous local operation",
      "Multi-camera event-driven intelligence",
      "Perimeter and safety monitoring",
      "Privacy-preserving on-premise processing",
    ],
    useCases: [
      "Perimeter monitoring",
      "Multi-camera intelligence",
      "Event-driven alerts",
      "Remote operations support",
      "Safety event detection",
    ],
    outcomes: [
      "Operational resilience during outages",
      "Sensitive data remains on-premise",
      "Faster event response",
      "Continuous perimeter and asset protection",
    ],
    metrics: [
      { value: "99.9%", label: "Local uptime target" },
      { value: "Zero", label: "Raw video to cloud" },
      { value: "Multi-cam", label: "Correlated event detection" },
    ],
    deploymentHighlights: [
      "Maintain intelligence during network outages or degraded connectivity",
      "Correlate events across multiple cameras and sensor inputs locally",
      "Keep sensitive facility data on-premise with privacy-first architecture",
      "Support remote operations teams with event-driven, not stream-based, updates",
    ],
    deploymentSteps: [
      { title: "Secure", text: "Deploy hardened edge nodes across perimeters and critical asset zones." },
      { title: "Detect", text: "Run multi-camera intelligence and safety models locally on-site." },
      { title: "Respond", text: "Trigger alerts and workflows without depending on cloud availability." },
    ],
    products: ["electron"],
    platformLayers: ["Edge Hardware", "AtomicOS", "ASNN SDK", "Atomic Center"],
    image: "/assets/solutions/heroes/solution-hero-critical-infrastructure.webp",
    seoTitle: "Critical Infrastructure Edge AI | Atomo",
    seoDescription:
      "Build resilient edge AI for critical infrastructure with local processing, event alerts and privacy by architecture.",
  },
  {
    slug: "transportation",
    name: "Transportation",
    headline: "Intelligence Across Moving Systems.",
    challenge:
      "Transportation networks require real-time analysis of vehicles, infrastructure and passenger environments across distributed locations.",
    cloudLimitation:
      "Uploading continuous video from transit hubs and fleet environments creates latency and bandwidth costs that impede timely decisions.",
    capabilities: [
      "Vehicle and fleet monitoring",
      "Traffic and infrastructure analysis",
      "Access control and event detection",
      "Edge processing at transit nodes",
    ],
    useCases: [
      "Fleet monitoring",
      "Traffic analysis",
      "Infrastructure monitoring",
      "Passenger safety",
      "Access control",
    ],
    outcomes: [
      "Timely detection of transport events",
      "Reduced cloud bandwidth requirements",
      "Distributed intelligence across nodes",
      "Improved fleet and hub operational visibility",
    ],
    metrics: [
      { value: "Hub-scale", label: "Transit node processing" },
      { value: "Fleet-wide", label: "Distributed deployment" },
      { value: "Low-latency", label: "On-site event alerts" },
    ],
    deploymentHighlights: [
      "Process video and sensor data at depots, hubs and transit stations",
      "Monitor fleet assets and infrastructure without continuous cloud upload",
      "Detect access, safety and traffic events across distributed nodes",
      "Scale intelligence as your network of transit locations grows",
    ],
    deploymentSteps: [
      { title: "Node setup", text: "Install edge compute at transit hubs, depots and key infrastructure points." },
      { title: "Analyze", text: "Run fleet, traffic and safety models locally at each node." },
      { title: "Coordinate", text: "Aggregate alerts across locations for network-wide operational visibility." },
    ],
    products: ["electron", "proton"],
    platformLayers: ["Edge Hardware", "AtomicOS", "ASNN SDK"],
    image: "/assets/solutions/heroes/solution-hero-transportation.webp",
    seoTitle: "Transportation Edge AI | Atomo",
    seoDescription:
      "Power transportation intelligence with edge AI for fleet monitoring, traffic analysis and infrastructure visibility.",
  },
  {
    slug: "utilities",
    name: "Utilities",
    headline: "Edge Intelligence for Essential Services.",
    challenge:
      "Utility operators need continuous asset monitoring and operational alerts across remote and distributed infrastructure.",
    cloudLimitation:
      "Remote sites with limited bandwidth cannot efficiently stream all sensor and visual data to centralized cloud systems.",
    capabilities: [
      "Asset and grid monitoring",
      "Remote operations support",
      "Equipment intelligence at the edge",
      "Event-driven operational alerts",
    ],
    useCases: [
      "Grid monitoring",
      "Asset monitoring",
      "Remote operations",
      "Equipment intelligence",
      "Operational alerts",
    ],
    outcomes: [
      "Earlier detection of equipment anomalies",
      "Reduced data transmission costs",
      "Continued operation in low-bandwidth areas",
      "Reliable monitoring across remote substations",
    ],
    metrics: [
      { value: "Remote", label: "Low-bandwidth sites" },
      { value: "Edge", label: "On-site anomaly detection" },
      { value: "Fleet", label: "Multi-site management" },
    ],
    deploymentHighlights: [
      "Monitor transformers, substations and remote assets without full data backhaul",
      "Detect equipment anomalies and safety events at the source",
      "Operate reliably in areas with limited or intermittent connectivity",
      "Manage distributed utility assets from a single fleet dashboard",
    ],
    deploymentSteps: [
      { title: "Deploy", text: "Install edge nodes at substations, plants and remote monitoring points." },
      { title: "Monitor", text: "Run asset and grid intelligence models locally on each site." },
      { title: "Alert", text: "Send operational alerts to control rooms without streaming all sensor data." },
    ],
    products: ["electron"],
    platformLayers: ["Edge Hardware", "AtomicOS", "ASNN SDK", "Atomic Center"],
    image: "/assets/solutions/heroes/solution-hero-utilities.webp",
    seoTitle: "Utilities Edge AI | Atomo",
    seoDescription:
      "Monitor utility assets and operations with edge AI designed for remote, bandwidth-constrained environments.",
  },
  {
    slug: "defence-aerospace",
    name: "Defence & Aerospace",
    headline: "Secure Edge Intelligence for Demanding Environments.",
    challenge:
      "Defence and aerospace applications require local AI processing in disconnected, low-bandwidth and security-sensitive environments.",
    cloudLimitation:
      "Cloud-dependent architectures are unsuitable for operations that require autonomy, data sovereignty and intermittent connectivity.",
    capabilities: [
      "Local AI processing without continuous connectivity",
      "Event-driven communication",
      "Edge autonomy for disconnected operation",
      "Secure deployment architecture",
    ],
    useCases: [
      "Disconnected operation",
      "Low-bandwidth environments",
      "Event-driven intelligence",
      "Secure edge deployment",
    ],
    outcomes: [
      "Intelligence where connectivity is limited",
      "Reduced data exposure",
      "Autonomous edge decision-making",
      "Mission-ready operation in disconnected environments",
    ],
    metrics: [
      { value: "Offline", label: "Disconnected operation" },
      { value: "Secure", label: "Data sovereignty on-site" },
      { value: "Event-only", label: "Minimal data transmission" },
    ],
    deploymentHighlights: [
      "Run AI workloads autonomously when cloud links are unavailable",
      "Transmit only mission-relevant events, not continuous raw feeds",
      "Deploy in security-sensitive environments with on-premise processing",
      "Support intermittent sync for updates and fleet management when connected",
    ],
    deploymentSteps: [
      { title: "Harden", text: "Deploy secure edge hardware in disconnected or low-bandwidth environments." },
      { title: "Process", text: "Run mission-critical AI models locally with full on-site autonomy." },
      { title: "Sync", text: "Transmit event summaries and receive updates when connectivity is available." },
    ],
    products: ["electron"],
    platformLayers: ["Edge Hardware", "AtomicOS", "ASNN SDK"],
    image: "/assets/solutions/heroes/solution-hero-defence-aerospace.webp",
    seoTitle: "Defence & Aerospace Edge AI | Atomo",
    seoDescription:
      "Explore edge AI infrastructure for defence and aerospace with local processing and disconnected operation capabilities.",
  },
];

function getSolution(slug) {
  return solutions.find((s) => s.slug === slug);
}

module.exports = { solutions, getSolution };
