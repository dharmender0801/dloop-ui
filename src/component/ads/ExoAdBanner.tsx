import { useEffect } from "react";

interface Props {
    zoneId: number;
    className?: string;
}

// injects ExoClick's ad-provider.js loader once per page, no matter how
// many banner instances are mounted
let exoScriptPromise: Promise<void> | null = null;
const loadExoScript = () => {
    if (exoScriptPromise) return exoScriptPromise;
    exoScriptPromise = new Promise((resolve) => {
        if (document.querySelector('script[src="//a.magsrv.com/ad-provider.js"]')) {
            resolve();
            return;
        }
        const script = document.createElement("script");
        script.type = "text/javascript";
        script.async = true;
        script.dataset.cfasync = "false";
        script.src = "//a.magsrv.com/ad-provider.js";
        script.onload = () => resolve();
        script.onerror = () => resolve();
        document.body.appendChild(script);
    });
    return exoScriptPromise;
};

export default function ExoAdBanner({ zoneId, className }: Props) {
    useEffect(() => {
        let cancelled = false;
        loadExoScript().then(() => {
            if (cancelled) return;
            (window as any).AdProvider = (window as any).AdProvider || [];
            (window as any).AdProvider.push({ serve: {} });
        });
        return () => {
            cancelled = true;
        };
    }, [zoneId]);

    return <ins className={className} data-zoneid={zoneId} />;
}