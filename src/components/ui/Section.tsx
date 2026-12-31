import type { ReactNode } from "react";
import { PART_TITLE } from "./styles";

interface Props {
    title: string;
    hint?: ReactNode;
    children: ReactNode;
}

/** A titled part of a page, sitting right on its band. */
export function Section({ title, hint, children }: Props) {
    return (
        <section className="flex flex-col gap-3">
            <h2 className={PART_TITLE}>{title}</h2>
            {hint ? <p className="max-w-prose">{hint}</p> : null}
            {children}
        </section>
    );
}
