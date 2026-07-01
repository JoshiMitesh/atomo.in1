const developerHeroPages = [
  {
    path: "/developers",
    seoTitle: "Developers | Atomo Edge AI Platform",
    seoDescription: "Build, deploy and manage AI workloads on Atomo edge infrastructure.",
    image: "/developersImage/developer-overview.png",
    bgPosition: "50% top",
    theme: "light",
    titleLines: ["GREAT", "SOLUTIONS", "TAKE TIME"],
    lead: "We're creating technology that moves industries forward.",
    note: "Something exceptional is coming.",
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Developers" }],
  },
  {
    path: "/developers/documentation",
    seoTitle: "Developer Documentation | Atomo",
    seoDescription: "Documentation for AtomicOS, ASNN SDK and Atomo edge hardware.",
    image: "/developersImage/documentation.png",
    bgPosition: "55% top",
    theme: "light",
    titleLines: ["BEYOND", "WHAT EXISTS"],
    lead: "We're building experiences that set new standards.",
    note: "Stay tuned for what's next.",
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Developers", href: "/developers" },
      { label: "Documentation" },
    ],
  },
  {
    path: "/developers/ai-engineer-program",
    seoTitle: "AI Engineer Program | Atomo",
    seoDescription: "Structured program for AI engineers building production edge AI workloads on Atomo.",
    image: "/developersImage/ai-engineer-program.png",
    bgPosition: "50% top",
    theme: "light",
    titleLines: ["INNOVATION", "IN PROGRESS"],
    lead: "Every breakthrough begins with a bold step.",
    note: "We're working on something extraordinary.",
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Developers", href: "/developers" },
      { label: "AI Engineer Program" },
    ],
  },
  {
    path: "/developers/remote-access",
    seoTitle: "Remote Access Program | Atomo",
    seoDescription: "Secure remote access to Atomo hardware for development, testing and validation.",
    image: "/developersImage/remote-access-program.png",
    bgPosition: "50% top",
    theme: "dark",
    titleLines: ["THE NEXT LEAP", "IS LOADING"],
    lead: "Powerful ideas. Expertly engineered. Built for impact.",
    note: "Get ready for what's ahead.",
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Developers", href: "/developers" },
      { label: "Remote Access" },
    ],
  },
  {
    path: "/support",
    seoTitle: "Support | Atomo",
    seoDescription: "Technical support and resources for Atomo edge AI deployments.",
    image: "/developersImage/support.png",
    bgPosition: "50% top",
    theme: "dark",
    titleLines: ["SHAPING TOMORROW,", "TODAY"],
    lead: "We're building solutions that empower a smarter world.",
    note: "Something meaningful is on the way.",
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Support" }],
  },
];

const developerHeroPathSet = new Set(developerHeroPages.map((page) => page.path));

function getDeveloperHero(path) {
  return developerHeroPages.find((page) => page.path === path) || null;
}

module.exports = { developerHeroPages, developerHeroPathSet, getDeveloperHero };
