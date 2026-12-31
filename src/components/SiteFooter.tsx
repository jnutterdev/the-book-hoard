import { cacheLife } from "next/cache";
import { TornEdge } from "@/components/ui/Band";
import { Print } from "@/components/ui/Print";
import { BAND_LINK } from "@/components/ui/styles";

/** Cached so the footer stays in the static shell, but still rolls over in January without a rebuild. */
async function CurrentYear() {
    "use cache";
    cacheLife("hours");
    return new Date().getFullYear();
}

export function SiteFooter() {
    return (
        <footer className="relative mt-8 bg-brand-text text-brand-surface [--focus-ring:var(--color-brand-surface)]">
            <TornEdge tone="ink" />
            <div className="grain relative flex flex-col overflow-hidden md:min-h-90 md:justify-center">
                <div className="gutter relative z-10 flex flex-col gap-3 pt-16 pb-8 md:max-w-[42%] md:py-16">
                    <p className="font-heading text-4xl leading-none font-medium md:text-5xl">Here be books.</p>
                    <p>
                        Prints by Albrecht Dürer and Martin Schongauer. Public domain, from{" "}
                        <a href="https://www.metmuseum.org/art/collection" className={BAND_LINK}>
                            The Metropolitan Museum of Art
                        </a>
                        .
                    </p>
                    <p>
                        © <CurrentYear /> The Book Hoard · Built by{" "}
                        <a href="https://ashtephra.com" className={BAND_LINK}>
                            ashtephra
                        </a>
                    </p>
                </div>
                <Print
                    name="michael"
                    alt=""
                    className="h-auto w-full opacity-85 md:absolute md:top-0 md:right-0 md:h-full md:w-[64%] md:max-w-260 md:object-cover md:object-[0%_12%]"
                />
            </div>
        </footer>
    );
}
