import type { ReactNode } from "react";

export default function AppLayout({ children }: { children: ReactNode }) {
    return <div className="min-w-0 lg:ml-48">{children}</div>;
}
