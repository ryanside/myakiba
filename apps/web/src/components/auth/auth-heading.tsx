import { Link } from "@tanstack/react-router";
import { MyAkibaLogo } from "@/components/myakiba-logo";

type AuthHeadingProps = {
  readonly title: string;
  readonly subtitle?: string;
};

export function AuthHeading({ title, subtitle }: AuthHeadingProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2">
      <Link to="/" aria-label="myakiba home">
        <MyAkibaLogo size="full" className="size-28" />
      </Link>
      <div className="text-center">
        <h1 className="text-2xl font-medium">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-2">{subtitle}</p>}
      </div>
    </div>
  );
}
