const caseStudies = [
  {
    slug: "manufacturing-quality-inspection",
    title: "Real-Time Quality Inspection on the Factory Floor",
    industry: "Manufacturing",
    customer: "Industrial manufacturer (India)",
    region: "Western India",
    scope: "4 production lines · 12 camera stations",
    overview:
      "Edge AI vision deployed on the production line for defect detection without sending every camera frame to the cloud.",
    context:
      "A large industrial manufacturer ran high-throughput assembly lines with manual and semi-automated quality checks. Camera feeds existed at key stations, but inspection logic depended on delayed cloud review or operator spot-checks.",
    challenge:
      "Quality teams needed millisecond-level inspection on active production lines. Cloud round-trips introduced latency, bandwidth costs, and downtime risk whenever connectivity dropped, unacceptable for continuous manufacturing.",
    approach:
      "Atomo worked with plant engineering to map inspection points, model requirements, and alert workflows. We deployed edge processing at line-side stations so inference runs locally and only anomalies sync upstream.",
    deployed: [
      "Atomo Electron processing units at four production lines",
      "AtomicOS runtime with secure boot and OTA-ready updates",
      "ASNN SDK-powered machine-vision models for defect detection",
      "Local alert routing to line supervisors and QA dashboards",
      "Policy-controlled sync of summaries and incident clips",
    ],
    outcomes: [
      "Faster anomaly response on active production lines",
      "Reduced dependency on continuous cloud connectivity",
      "Privacy-preserving processing inside the facility",
      "Lower bandwidth use across camera networks",
    ],
    platform: ["Electron", "AtomicOS", "ASNN SDK"],
    solutionSlug: "manufacturing",
    featured: true,
    heroImage: "/assets/videos/home-cover/atomo-home-cover-poster.webp",
  },
  {
    slug: "smart-city-traffic-intelligence",
    title: "Local Traffic & Crowd Intelligence for Urban Systems",
    industry: "Smart Cities",
    customer: "Municipal smart-infrastructure program",
    region: "Urban metro corridor",
    scope: "18 intersections · distributed camera network",
    overview:
      "Camera analytics at intersections and public spaces, processed locally for real-time decisions and reduced bandwidth load.",
    context:
      "A municipal program expanded CCTV coverage across intersections and public spaces to improve traffic flow and incident awareness. Existing architecture relied on streaming HD video to a central operations center.",
    challenge:
      "City operators required real-time event detection across distributed camera networks. Continuous cloud upload of HD streams was impractical, raised data-sovereignty concerns, and delayed response for field teams.",
    approach:
      "Atomo deployed distributed edge nodes at intersection cabinets and hub sites. Detection models run on-site; Atomic Center provides fleet visibility, OTA model updates, and controlled sync to city operations.",
    deployed: [
      "Atomo Proton edge nodes at intersection and hub locations",
      "On-site traffic and crowd detection models via ASNN SDK",
      "Atomic Center for fleet management and remote updates",
      "Local alerting to traffic operations and field teams",
      "Bandwidth-aware sync of events and analytics summaries",
    ],
    outcomes: [
      "Lower bandwidth use across camera networks",
      "Local alerting for operators and field teams",
      "Scalable deployment across multiple sites",
      "Privacy-conscious processing at the edge",
    ],
    platform: ["Proton", "AtomicOS", "Atomic Center", "ASNN SDK"],
    solutionSlug: "smart-cities",
    featured: true,
    heroImage: "/assets/videos/home-cover/atomo-home-cover-poster.webp",
  },
  {
    slug: "construction-site-safety",
    title: "Edge Safety Monitoring on Active Construction Sites",
    industry: "Construction",
    customer: "Infrastructure construction firm",
    region: "Multi-site infrastructure project",
    scope: "3 active sites · perimeter and zone monitoring",
    overview:
      "On-site vision and sensor fusion for PPE compliance and hazard awareness, intelligence where the site operates.",
    context:
      "An infrastructure contractor managed large, dynamic construction sites with rotating crews, heavy equipment, and intermittent connectivity. Safety oversight depended on manual patrols and after-the-fact footage review.",
    challenge:
      "Sites needed safety intelligence without relying on fragile cloud links or delayed review of footage. PPE compliance and hazard awareness had to be visible to supervisors in real time.",
    approach:
      "Atomo installed rugged edge hardware at site perimeters and high-risk zones. Safety models run locally; supervisors receive real-time alerts while incident clips store and sync when uplink is available.",
    deployed: [
      "Atomo Electron units at three active construction sites",
      "PPE compliance and hazard-detection vision models",
      "AtomicOS for reliable field operation and secure updates",
      "ASNN SDK for model deployment and iteration",
      "Atomic Center for centralized fleet visibility across sites",
    ],
    outcomes: [
      "Earlier visibility into safety events on site",
      "Operations continue when uplink is limited",
      "Centralized fleet management via Atomic Center",
      "Reduced manual patrol dependency for routine checks",
    ],
    platform: ["Electron", "AtomicOS", "ASNN SDK", "Atomic Center"],
    solutionSlug: "construction",
    featured: false,
    heroImage: "/assets/videos/home-cover/atomo-home-cover-poster.webp",
  },
  {
    slug: "critical-infrastructure-monitoring",
    title: "Resilient Monitoring for Critical Infrastructure",
    industry: "Critical Infrastructure",
    customer: "Energy & utilities operator",
    region: "Distributed asset network",
    scope: "Remote substations · perimeter monitoring",
    overview:
      "Continuous edge analytics for infrastructure assets with secure local execution and controlled cloud integration.",
    context:
      "An energy and utilities operator monitored remote substations and perimeter assets across a geographically dispersed network. Legacy systems sent raw sensor and video data to centralized cloud platforms.",
    challenge:
      "Remote assets need 24/7 monitoring with strict security and uptime requirements. Cloud-only architectures created single points of failure when connectivity degraded or upstream systems were unavailable.",
    approach:
      "Atomo deployed edge-native processing at substation and perimeter sites. Sensor and video data is analyzed locally with encrypted modules, secure boot, and OTA-ready AtomicOS for long-running field deployments.",
    deployed: [
      "Atomo Neutron edge nodes at remote substation sites",
      "Continuous local analytics for sensor and video inputs",
      "AtomicOS with secure boot and encrypted runtime",
      "Atomic Center for unified monitoring across distributed assets",
      "Controlled sync of alerts and operational summaries",
    ],
    outcomes: [
      "Local intelligence during network interruptions",
      "Security-oriented edge architecture",
      "Unified monitoring across distributed assets",
      "Sensitive operational data remains on-premise",
    ],
    platform: ["Neutron", "AtomicOS", "Atomic Center"],
    solutionSlug: "critical-infrastructure",
    featured: false,
    heroImage: "/assets/videos/home-cover/atomo-home-cover-poster.webp",
  },
  {
    slug: "transportation-fleet-vision",
    title: "Vision Intelligence for Transportation Hubs",
    industry: "Transportation",
    customer: "Regional logistics & transit operator",
    region: "Multi-hub logistics network",
    scope: "5 depots · loading bays and transit zones",
    overview:
      "Edge AI for loading bays and transit zones: load analysis, occupancy, and operational visibility without cloud bottlenecks.",
    context:
      "A regional logistics and transit operator managed high-motion depots and loading bays with continuous camera coverage. Operations teams needed immediate visibility into bay occupancy, load activity, and zone events.",
    challenge:
      "High-motion environments generated large video volumes. Operators needed immediate insights at depots and hubs, not after-the-fact cloud processing that consumed bandwidth and delayed decisions.",
    approach:
      "Atomo deployed edge nodes at depot and transit locations. Optimized vision models run on-site; ASNN SDK simplifies model deployment while Atomic Center coordinates updates across the network.",
    deployed: [
      "Atomo Electron edge nodes at five depot locations",
      "On-site vision models for load analysis and occupancy",
      "ASNN SDK for consistent model rollout across sites",
      "Atomic Center for fleet coordination and OTA updates",
      "Local dashboards for depot operations teams",
    ],
    outcomes: [
      "Real-time operational visibility at the edge",
      "Efficient use of network capacity",
      "Consistent model rollout across sites",
      "Timely detection of hub and transit events",
    ],
    platform: ["Electron", "AtomicOS", "ASNN SDK", "Atomic Center"],
    solutionSlug: "transportation",
    featured: false,
    heroImage: "/assets/videos/home-cover/atomo-home-cover-poster.webp",
  },
];

function getCaseStudy(slug) {
  return caseStudies.find((cs) => cs.slug === slug);
}

function getFeaturedCaseStudies() {
  return caseStudies.filter((cs) => cs.featured);
}

module.exports = { caseStudies, getCaseStudy, getFeaturedCaseStudies };
