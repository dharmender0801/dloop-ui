import { useEffect, useRef } from "react";

declare global {
    interface Window {
        AdProvider: any[];
    }
}

let scriptLoaded = false;

interface Props {
    zoneId: number;
    className: string;
}

export default function AdProviderBanner({ zoneId, className }: Props) {
    const adRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const renderAd = () => {
            if (!adRef.current) return;

            adRef.current.innerHTML = "";

            const ins = document.createElement("ins");
            ins.className = className;
            ins.setAttribute("data-zoneid", String(zoneId));

            adRef.current.appendChild(ins);

            window.AdProvider = window.AdProvider || [];
            window.AdProvider.push({
                serve: {},
            });
        };

        if (scriptLoaded) {
            renderAd();
            return;
        }

        const existing = document.querySelector(
            'script[src="https://a.magsrv.com/ad-provider.js"]'
        );

        if (existing) {
            scriptLoaded = true;
            renderAd();
            return;
        }

        const script = document.createElement("script");
        script.src = "https://a.magsrv.com/ad-provider.js";
        script.async = true;

        script.onload = () => {
            scriptLoaded = true;
            renderAd();
        };

        document.body.appendChild(script);
    }, [zoneId]);

    return <div ref={adRef} />;
}