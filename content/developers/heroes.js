const developerHeroPages = [
  {
    path: "/developers",
    seoTitle: "Developers | Atomo Edge AI Platform",
    seoDescription:
      "Build applications, AI models, automations, and hardware integrations on Atomo's unified Edge AI platform.",
    image: "/developersImage/developer-overview.png",
    bgPosition: "50% top",
    theme: "light",
    eyebrow: "Developers",
    titleLines: ["Build the Future of Intelligent", "Edge Computing"],
    lead:
      "Develop applications, AI models, automations, and hardware integrations on Atomo's unified Edge AI platform. Whether you're creating smart home solutions, industrial automation, robotics, or AI-powered products, Atomo provides the SDKs, APIs, documentation, and tools you need.",
    ctas: [
      { label: "Start Building", href: "/contact?interest=developers", primary: true },
      { label: "Read Documentation", href: "/developers/documentation" },
      { label: "Download SDK", href: "https://drive.google.com/file/d/1uiMjl1IZYaEiyr62jvtb8GYL47IpiRpD/view?usp=drive_link" },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Developers" }],
    contentView: "overview",
  },
  {
    path: "/developers/documentation",
    seoTitle: "Developer Documentation | Atomo",
    seoDescription:
      "Comprehensive documentation for Atomo hardware, AtomicOS, ASNN SDK, AI deployment, and tutorials.",
    image: "/developersImage/documentation.png",
    bgPosition: "55% top",
    theme: "light",
    eyebrow: "Documentation",
    title: "Learn. Build. Deploy.",
    lead:
      "Comprehensive documentation covering every stage of development, from powering on your first device to deploying production-ready AI applications.",
    ctas: [
      { label: "Quick Start", href: "/developers/documentation", primary: true },
      { label: "Hardware Docs", href: "/developers/documentation" },
      { label: "AI Guides", href: "/developers/documentation" },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Developers", href: "/developers" },
      { label: "Documentation" },
    ],
    contentView: "documentation",
  },
  {
    path: "/developers/ai-engineer-program",
    seoTitle: "AI Engineer Program | Atomo",
    seoDescription:
      "Join the Atomo AI Engineer Program for early SDK access, beta hardware, mentoring, and edge AI deployment resources.",
    image: "/developersImage/ai-engineer-program.png",
    bgPosition: "50% top",
    theme: "light",
    eyebrow: "AI Engineer Program",
    title: "Build Intelligent Applications with Atomo AI",
    lead:
      "Join our AI Engineer Program to access exclusive tools, early releases, developer hardware, technical mentoring, and deployment resources for Edge AI development.",
    ctas: [
      { label: "Apply to Program", href: "/contact?interest=ai-engineer-program", primary: true },
      { label: "View Benefits", href: "/developers/ai-engineer-program" },
      { label: "Explore Models", href: "/developers/ai-engineer-program" },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Developers", href: "/developers" },
      { label: "AI Engineer Program" },
    ],
    contentView: "ai-engineer-program",
  },
  {
    path: "/developers/remote-access",
    seoTitle: "Remote Access Program | Atomo",
    seoDescription:
      "Secure remote device management for Atomo edge hardware: shell access, OTA updates, monitoring, and fleet diagnostics.",
    image: "/developersImage/remote-access-program.png",
    bgPosition: "50% top",
    theme: "dark",
    eyebrow: "Remote Access Program",
    title: "Secure Remote Device Management",
    lead:
      "Manage thousands of Atomo devices from anywhere in the world with encrypted remote access, diagnostics, software deployment, monitoring, and debugging.",
    ctas: [
      { label: "Request Access", href: "/contact?interest=remote-access" },
      { label: "View Features", href: "/developers/remote-access" },
      { label: "Security Overview", href: "/developers/remote-access" },
    ],
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Developers", href: "/developers" },
      { label: "Remote Access" },
    ],
    contentView: "remote-access",
  },
  {
    path: "/support",
    seoTitle: "Support | Atomo",
    seoDescription:
      "Technical support for Atomo edge AI deployments: device setup, AtomicOS, SDK, AI models, fleet diagnostics, and enterprise assistance.",
    image: "/developersImage/support.png",
    bgPosition: "50% top",
    theme: "dark",
    eyebrow: "Support",
    title: "Expert Support for Edge Deployments",
    lead: "Get technical support and resources for Atomo edge AI deployments, from device setup to production troubleshooting.",
    ctas: [
      { label: "Contact Support", href: "/contact?interest=support" },
      { label: "Browse Docs", href: "/developers/documentation" },
      { label: "View FAQ", href: "/support" },
    ],
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Support" }],
    contentView: "support",
  },
];

const developerContentPaths = new Set(
  developerHeroPages.filter((page) => page.contentView).map((page) => page.path)
);

const developerHeroPathSet = new Set(developerHeroPages.map((page) => page.path));

function getDeveloperHero(path) {
  return developerHeroPages.find((page) => page.path === path) || null;
}

module.exports = {
  developerHeroPages,
  developerHeroPathSet,
  developerContentPaths,
  getDeveloperHero,
};
