const ctaMap = {
  talk: { label: "Talk to Atomo", href: "/contact", variant: "primary" },
  demo: { label: "Request a Demo", href: "/contact?interest=demo", variant: "primary" },
  specs: { label: "Get Specifications", href: "/contact?interest=specs", variant: "secondary" },
  platform: { label: "Explore the Platform", href: "/platform", variant: "primary" },
  deployment: { label: "Discuss a Deployment", href: "/contact?interest=enterprise", variant: "primary" },
  product: { label: "Discuss Your Deployment", href: "/contact?interest=product", variant: "primary" },
  developer: { label: "Developer Access", href: "/contact?interest=developer", variant: "primary" },
  investor: { label: "Discover the Vision", href: "/company/founder-vision", variant: "secondary" },
  partner: { label: "Partner Enquiry", href: "/contact?interest=partnership", variant: "primary" },
  career: { label: "Join the Mission", href: "/company/careers", variant: "primary" },
  support: { label: "Get Support", href: "/support", variant: "secondary-light" },
  vision: { label: "Watch the Atomo Vision", href: "/", variant: "secondary" },
};

function getCta(type, overrideLabel, overrideHref, className = "") {
  const cta = ctaMap[type] || ctaMap.talk;
  const variant = cta.variant || "primary";
  let baseClasses =
    variant === "primary"
      ? "btn-primary"
      : variant === "secondary-light"
        ? "btn-secondary-light"
        : "btn-secondary";
  if (className.includes("btn-")) baseClasses = className;
  else if (className) baseClasses = `${baseClasses} ${className}`;
  return {
    href: overrideHref || cta.href,
    label: overrideLabel || cta.label,
    className: baseClasses.trim(),
  };
}

module.exports = { ctaMap, getCta };
