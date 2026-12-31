import { getImageProps } from "next/image";
import { PRINTS, printSrc, type PrintName } from "@/lib/prints";

interface Props {
    name: PrintName;
    /** Empty for prints that are only decoration. */
    alt: string;
    /** For a print at the top of the page. The rest load as they get close. */
    eager?: boolean;
    className?: string;
}

/** One of the large prints. Phones get their own cut, since shrinking a dot screen makes it muddy. */
export function Print({ name, alt, eager = false, className = "" }: Props) {
    const [width, height] = PRINTS[name].wide;
    const [phoneWidth, phoneHeight] = PRINTS[name].phone;
    const { props } = getImageProps({
        src: printSrc(name, "phone"),
        alt,
        width: phoneWidth,
        height: phoneHeight,
        unoptimized: true,
        loading: eager ? "eager" : "lazy",
        fetchPriority: eager ? "high" : "auto",
    });

    return (
        <picture className="contents">
            <source media="(min-width: 48rem)" srcSet={printSrc(name, "wide")} width={width} height={height} />
            <img {...props} alt={alt} className={className} />
        </picture>
    );
}
