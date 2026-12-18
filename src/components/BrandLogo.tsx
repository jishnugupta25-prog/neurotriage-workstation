import logo from "@/assets/neurotriage-logo.png.asset.json";

export function BrandLogo({ className = "size-12" }: { className?: string }) {
  return (
    <img
      src={logo.url}
      alt="NeuroTriage AI — illuminated brain inside a CT scanner"
      className={`${className} shrink-0 rounded-md object-cover`}
    />
  );
}
