import { useEffect, useState } from "react";
import { X } from "lucide-react";
import ExoAdBanner from "./ExoAdBanner";

interface Props {
    onAdComplete: () => void;
}

const SKIP_AFTER_SECONDS = 5;

export default function VideoAd({ onAdComplete }: Props) {
    const [secondsLeft, setSecondsLeft] = useState(SKIP_AFTER_SECONDS);

    useEffect(() => {
        if (secondsLeft <= 0) return;
        const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
        return () => clearTimeout(t);
    }, [secondsLeft]);

    const canSkip = secondsLeft <= 0;

    return (
        <div className="absolute inset-0 bg-black z-[60] flex flex-col">
            {/* Main Ad Area */}
            <div className="flex-1 flex items-center justify-center p-6 bg-[#0a0a0a]">
                <div className="w-full max-w-[640px]">
                    {/* Ad Banner */}
                    <div className="flex justify-center">
                        <ExoAdBanner zoneId={5966756} className="eas6a97888e10" />
                    </div>
                    <div className="flex justify-center">
                        <ExoAdBanner zoneId={5966756} className="eas6a97888e10" />
                    </div>
                    <div className="flex justify-center">
                        <iframe
                            src="https://a.magsrv.com/iframe.php?idzone=5966686&size=300x250"
                            width={300}
                            height={250}
                            scrolling="no"
                            marginWidth={0}
                            marginHeight={0}
                            frameBorder={0}
                            title="Ad"
                            className="rounded-xl border-0 bg-black"
                        />
                    </div>
                </div>
            </div>

            {/* Skip Button */}
            <div className="absolute top-6 right-6 z-10">
                <button
                    onClick={canSkip ? onAdComplete : undefined}
                    disabled={!canSkip}
                    className={`px-6 py-3 rounded-xl text-sm font-medium transition-all flex items-center gap-2 active:scale-95 ${canSkip
                        ? "bg-black/80 hover:bg-red-600 text-white"
                        : "bg-black/50 text-white/50 cursor-not-allowed"
                        }`}
                >
                    <X size={18} />
                    {canSkip ? "Skip Ad" : `Skip in ${secondsLeft}s`}
                </button>
            </div>
        </div>
    );
}