const documentationSections = [
  {
    id: "getting-started",
    title: "Getting Started",
    items: [
      { label: "Introduction", href: "/developers" },
      { label: "Quick Start", href: "/platform/asnn-sdk" },
    ],
  },
  {
    id: "hardware-documentation",
    title: "Hardware Documentation",
    items: [
      { label: "Electron", href: "/products/electron" },
      { label: "Proton", href: "/products/proton" },
      { label: "Neutron", href: "/products/neutron" },
    ],
  },
  {
    id: "software-documentation",
    title: "Software Documentation",
    items: [
      { label: "AtomicOS", href: "/platform/atomicos" },
      { label: "SDK Installation", href: "/platform/asnn-sdk" },
    ],
  },
  {
    id: "ai-documentation",
    title: "AI Documentation",
    items: [
      { label: "Model Conversion", href: "/developers/ai-engineer-program" },
      { label: "ONNX Deployment", href: "/developers/ai-engineer-program" },
      { label: "TensorFlow Lite", href: "/developers/ai-engineer-program" },
      { label: "PyTorch Export", href: "/developers/ai-engineer-program" },
      { label: "YOLO Deployment", href: "/developers/ai-engineer-program" },
      { label: "Quantization", href: "/platform/asnn-sdk" },
      { label: "Hardware Acceleration", href: "/developers/ai-engineer-program" },
    ],
  },
  {
    id: "tutorials",
    title: "Tutorials",
    items: [
      { label: "Beginner", href: "/contact?interest=developers" },
      { label: "Intermediate", href: "/contact?interest=developers" },
      { label: "Advanced", href: "/developers/ai-engineer-program" },
      { label: "Enterprise", href: "/contact?interest=enterprise" },
    ],
  },
];

const aiEngineerAreas = [
  {
    title: "Computer Vision",
    items: ["Object Detection", "Image Classification", "Instance Segmentation", "Pose Estimation"],
  },
  {
    title: "Natural Language AI",
    items: ["Voice Commands", "Speech Recognition", "Chat Interfaces", "Local LLM Integration"],
  },
  {
    title: "Edge Intelligence",
    items: ["Sensor Fusion", "Predictive Maintenance", "TinyML", "AI Automation"],
  },
];

const remoteAccessFeatures = [
  {
    title: "Remote Shell",
    text: "Secure terminal access for debugging.",
  },
  {
    title: "Remote Logs",
    text: "Collect real-time application and system logs.",
  },
  {
    title: "OTA Updates",
    text: "Deploy firmware and software securely.",
  },
  {
    title: "Live Monitoring",
    text: "Monitor CPU, RAM, storage, temperature, and network.",
  },
  {
    title: "Device Dashboard",
    text: "Manage all devices from a centralized console.",
  },
  {
    title: "File Management",
    text: "Upload and download files securely.",
  },
  {
    title: "Container Management",
    text: "Deploy Docker containers remotely.",
  },
  {
    title: "Network Diagnostics",
    text: "Ping, traceroute, bandwidth testing, and health checks.",
  },
  {
    title: "AI Deployment",
    text: "Deploy AI models remotely.",
  },
  {
    title: "Automation Sync",
    text: "Synchronize automation workflows across multiple devices.",
  },
];

const developerPrograms = {
  kicker: "Explore",
  title: "Developer programs and",
  titleAccent: "resources",
  cards: [
    {
      title: "Documentation",
      description: "Guides, references, and examples for every stage of development.",
      icon: "/assets/developers/programs/documentation.svg",
      tags: [
        { label: "Getting Started", href: "/developers/documentation" },
        { label: "Hardware", href: "/developers/documentation" },
        { label: "Software", href: "/developers/documentation" },
      ],
      href: "/developers/documentation",
    },
    {
      title: "AI Engineer Program",
      description: "Early access, mentorship, and resources for production edge AI workloads.",
      icon: "/assets/developers/programs/ai-engineer.svg",
      tags: [
        { label: "Onboarding", href: "/developers/ai-engineer-program#program-benefits" },
        { label: "Mentoring", href: "/developers/ai-engineer-program#program-benefits" },
        { label: "Certification", href: "/developers/ai-engineer-program#program-benefits" },
      ],
      href: "/developers/ai-engineer-program#program-benefits",
    },
    {
      title: "Remote Access Program",
      description: "Secure remote management, diagnostics, and fleet operations at scale.",
      icon: "/assets/developers/programs/remote-access.svg",
      tags: [
        { label: "OTA", href: "/developers/remote-access#remote-features" },
        { label: "Monitoring", href: "/developers/remote-access#remote-features" },
        { label: "Remote Shell", href: "/developers/remote-access#remote-features" },
      ],
      href: "/developers/remote-access#remote-features",
    },
  ],
  cta: {
    title: "Ready to build?",
    description: "Start developing intelligent edge applications with Atomo tools, hardware, and AI frameworks.",
    icon: "/assets/developers/programs/rocket.svg",
    buttonLabel: "Start Building",
    buttonHref: "/developers/documentation",
  },
};

module.exports = {
  programs: developerPrograms,
  overview: {
    introTitle: "Everything You Need to",
    introTitleAccent: "Build",
    introLead:
      "Atomo Developer Platform enables engineers, startups, enterprises, and makers to create next-generation intelligent devices using our hardware, operating system, AI framework, and automation ecosystem.",
    introNote:
      "From embedded firmware to cloud-connected AI applications, everything is designed with openness, security, and scalability in mind.",
    whatYouCanBuild: [
      { label: "Smart Home Solutions", icon: "/assets/developers/overview/industries/home.svg" },
      { label: "Industrial AI Systems", icon: "/assets/developers/overview/industries/factory.svg" },
      { label: "AI Edge Applications", icon: "/assets/developers/overview/industries/ai.svg" },
      { label: "Robotics", icon: "/assets/developers/overview/industries/robotics.svg" },
      { label: "Healthcare Devices", icon: "/assets/developers/overview/industries/healthcare.svg" },
      { label: "Agriculture Monitoring", icon: "/assets/developers/overview/industries/agriculture.svg" },
      { label: "Smart Energy Systems", icon: "/assets/developers/overview/industries/energy.svg" },
      { label: "Edge AI Applications", icon: "/assets/developers/overview/industries/edge.svg" },
    ],
    languages: [
      { label: "Python", icon: "/assets/developers/overview/languages/python.svg" },
      { label: "C++", icon: "/assets/developers/overview/languages/cpp.svg" },
      { label: "JavaScript", icon: "/assets/developers/overview/languages/javascript.svg" },
      { label: "TypeScript", icon: "/assets/developers/overview/languages/typescript.svg" },
      { label: "Go", icon: "/assets/developers/overview/languages/go.svg" },
      { label: "Rust", icon: "/assets/developers/overview/languages/rust.svg" },
    ],
    platforms: [
      { label: "Electron", icon: "/assets/developers/overview/platforms/electron.svg" },
      { label: "Proton", icon: "/assets/developers/overview/platforms/proton.svg" },
      { label: "Neutron", icon: "/assets/developers/overview/platforms/neutron.svg" },
      { label: "AtomicOS", icon: "/assets/developers/overview/platforms/atomicos.svg" },
      { label: "Linux", icon: "/assets/developers/overview/platforms/linux.svg" },
      { label: "Docker", icon: "/assets/developers/overview/platforms/docker.svg" },
    ],
  },
  documentation: {
    introTitle: "Documentation Hub",
    introLead:
      "Explore structured guides across hardware, software, AI, and tutorials, organized for teams moving from first prototype to production deployment.",
    sections: documentationSections,
  },
  aiEngineerProgram: {
    introTitle: "Accelerate Edge AI Innovation",
    introNote:
      "Whether you're building computer vision systems, predictive analytics, or autonomous automation, the program provides everything required to accelerate innovation.",
    benefits: [
      "SDKs",
      "Beta Hardware",
      "AI Model Deployment Credits",
      "Dedicated Technical Support",
      "Developer Community",
      "Engineering Sessions",
      "Product Roadmap Access",
      "Sample Projects",
      "Performance Optimization Guides",
      "Certification",
    ],
    areas: aiEngineerAreas,
    models: [
      "YOLO",
      "TensorFlow Lite",
      "ONNX Runtime",
      "PyTorch",
      "OpenCV",
      "Darknet",
      "Keras",
      "Caffe",
      "SAM",
      "MobileNet",
      "EfficientNet",
    ],
    acceleration: ["CPU", "NPU"],
  },
  remoteAccess: {
    introTitle: "Built for Fleet-Scale Operations",
    introNote:
      "Designed for enterprises, OEMs, integrators, and developers deploying large-scale edge infrastructure.",
    features: remoteAccessFeatures,
    security: [
      "End-to-End Encryption",
      "Secure Authentication",
      "Role-Based Access Control (RBAC)",
      "Audit Logs",
      "Multi-Factor Authentication",
      "Secure Boot",
      "TPM Support",
      "Device Certificates",
    ],
  },
  support: {
    introTitle: "Technical Support for Edge AI Deployments",
    introLead:
      "Whether you are bringing up a first device, deploying models in the field, or operating a production fleet, our team helps you move from issue to resolution with clear guidance and practical next steps.",
    channels: [
      {
        title: "Contact Support",
        text: "Submit a technical request with device details, logs, and reproduction steps. Our engineering team will triage and respond.",
        href: "/contact?interest=support",
        label: "Open a request",
      },
      {
        title: "Documentation",
        text: "Self-serve guides for hardware, AtomicOS, ASNN SDK, AI deployment, connectivity, and cloud APIs.",
        href: "/developers/documentation",
        label: "Browse docs",
      },
      {
        title: "Remote Access",
        text: "Secure diagnostics, remote shell, OTA updates, and fleet monitoring for deployed Atomo devices.",
        href: "/developers/remote-access",
        label: "Learn more",
      },
      {
        title: "Enterprise Support",
        text: "Architecture reviews, integration planning, and deployment support for production rollouts.",
        href: "/contact?interest=enterprise",
        label: "Plan a deployment",
      },
    ],
    coverageTitle: "What we help with",
    coverageLead: "Support spans the full Atomo stack, from first boot to production operations.",
    coverage: [
      {
        title: "Device bring-up",
        text: "Power, networking, provisioning, and first-boot configuration across Electron, Proton, and Neutron.",
      },
      {
        title: "AtomicOS & SDK",
        text: "OS setup, ASNN SDK usage, APIs, libraries, CLI workflows, and application packaging.",
      },
      {
        title: "AI model deployment",
        text: "Model conversion, ONNX and TensorFlow Lite runtimes, quantization, and NPU acceleration.",
      },
      {
        title: "Connectivity",
        text: "Wi-Fi, Ethernet, BLE, MQTT, and Matter / Thread / Zigbee integration issues.",
      },
      {
        title: "Fleet operations",
        text: "Remote diagnostics, OTA updates, monitoring, and troubleshooting deployed device fleets.",
      },
      {
        title: "Production readiness",
        text: "Performance tuning, security hardening, and guidance for scale-out deployments.",
      },
    ],
    processTitle: "How support works",
    process: [
      {
        step: "01",
        title: "Submit a request",
        text: "Share your product, software version, environment, and a clear description of the issue.",
      },
      {
        step: "02",
        title: "Triage & diagnosis",
        text: "We classify severity, request logs or remote access if needed, and identify the root cause.",
      },
      {
        step: "03",
        title: "Resolution & follow-up",
        text: "You receive a fix path, workaround, or configuration guidance, and confirmation when closed.",
      },
    ],
    beforeYouContact: [
      "Device model and firmware / AtomicOS version",
      "Steps to reproduce the issue",
      "Relevant logs, screenshots, or error messages",
      "Network and deployment environment details",
      "Whether the issue appears on one device or across a fleet",
    ],
    faqs: [
      {
        question: "Who can request technical support?",
        answer:
          "Developers, partners, OEMs, and enterprise customers working with Atomo hardware or software can submit a support request. Include as much technical context as possible so we can respond efficiently.",
      },
      {
        question: "What information should I include in a support request?",
        answer:
          "Include the product name, firmware or AtomicOS version, SDK version if applicable, a clear problem statement, reproduction steps, and any logs or screenshots. For fleet issues, note how many devices are affected.",
      },
      {
        question: "Do you provide remote diagnostics?",
        answer:
          "Yes. Through the Remote Access Program, authorized teams can use encrypted remote shell, live logs, monitoring, and OTA tools to diagnose and resolve issues without on-site visits.",
      },
      {
        question: "Is documentation available before I contact support?",
        answer:
          "Yes. Start with Developer Documentation for setup, hardware references, APIs, and AI deployment guides. Many common issues are covered there, and it helps us accelerate resolution when you do need help.",
      },
      {
        question: "Can I get help planning a production deployment?",
        answer:
          "Absolutely. Use enterprise contact for architecture reviews, integration planning, security considerations, and rollout support tailored to your environment and scale.",
      },
      {
        question: "What are typical response expectations?",
        answer:
          "We triage all requests as they arrive and prioritize production-impacting issues. Response timing depends on severity and completeness of the information provided. For mission-critical deployments, discuss dedicated support options with our enterprise team.",
      },
    ],
    resources: [
      {
        href: "/developers/documentation",
        title: "Developer documentation",
        description: "Guides and references across hardware, software, and AI.",
      },
      {
        href: "/developers/remote-access",
        title: "Remote Access Program",
        description: "Secure fleet diagnostics, OTA, and remote management.",
      },
      {
        href: "/developers/ai-engineer-program",
        title: "AI Engineer Program",
        description: "Early access, mentoring, and edge AI deployment resources.",
      },
      {
        href: "/platform/atomic-center",
        title: "Atomic Center",
        description: "Device registration, monitoring, and operations console.",
      },
      {
        href: "/platform/asnn-sdk",
        title: "ASNN SDK",
        description: "SDKs and tooling for application and AI development.",
      },
      {
        href: "/products",
        title: "Edge hardware",
        description: "Explore Electron, Proton, Neutron, and related products.",
      },
    ],
  },
};
