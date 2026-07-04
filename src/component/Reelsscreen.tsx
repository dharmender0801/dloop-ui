import {
    Activity,
    BadgeCheck,
    Bookmark,
    Heart,
    History as HistoryIcon,
    Loader2,
    Maximize2,
    MessageCircle,
    Minimize2,
    MoreHorizontal,
    Pause,
    Play,
    Plus,
    RefreshCw,
    RotateCcw,
    RotateCw,
    Send,
    ShoppingBag,
    Volume2,
    VolumeX,
    X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const API_URL = "https://aiplus.mobinity.in/backend-service/content/getContents";
// NOTE: this token is hardcoded per the request that was shared with me.
// For production you should fetch this from your own auth flow / backend
// instead of shipping it inside the client bundle.
const AUTH_TOKEN =
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwiaWF0IjoxNzgzMDkyMjg4LCJleHAiOjE3ODM5NTYyODh9.TyV4KtsDnZE_0mK-FhTFGnmnZkS358xW2DQvh6R4HBw";
const PAGE_SIZE = 10;
const HISTORY_LIMIT = 300;
const HISTORY_KEY = "reels-watch-history";

interface ReelItem {
    id: string | number;
    title: string;
    videoUrl: string;
    description: string;
    thumbnail?: string;
}

interface HistoryEntry {
    id: string | number;
    title: string;
    thumbnail?: string;
    watchedAt: number;
}

// grabs the first present key out of a list of possible field names
const pick = (obj: any, keys: string[], fallback: any = undefined) => {
    for (const k of keys) {
        if (obj && obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
    }
    return fallback;
};

const timeAgo = (ts: number) => {
    const diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
};

const ReelsScreen = () => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const frameRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const progressBarRef = useRef<HTMLDivElement>(null);

    const [playing, setPlaying] = useState(true);
    const [liked, setLiked] = useState(false);
    const [saved, setSaved] = useState(false);
    const [progress, setProgress] = useState(0);
    const [duration, setDuration] = useState(0);
    const [current, setCurrent] = useState(0);
    const [showSwipeHint, setShowSwipeHint] = useState(true);
    const [showTapIcon, setShowTapIcon] = useState(false);
    const [adTopClosed, setAdTopClosed] = useState(false);
    const [adMidClosed, setAdMidClosed] = useState(false);
    const [adBottomClosed, setAdBottomClosed] = useState(false);
    const [soundOn, setSoundOn] = useState(true);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [videoAspect, setVideoAspect] = useState<"portrait" | "landscape" | "unknown">("unknown");

    // ----- reel feed state -----
    const [videos, setVideos] = useState<ReelItem[]>([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [pageNumber, setPageNumber] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // ----- watch history state -----
    const [history, setHistory] = useState<HistoryEntry[]>([]);
    const [historyLoaded, setHistoryLoaded] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);

    // ----- swipe / drag state -----
    const [dragPx, setDragPx] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const [animatingSwipe, setAnimatingSwipe] = useState(false);
    const dragStartY = useRef<number | null>(null);
    const containerHeightRef = useRef(0);
    const pendingIndexRef = useRef<number | null>(null);

    // ---------------------------------------------------------------------
    // Load watch history once on mount (persists across sessions)
    // ---------------------------------------------------------------------
    useEffect(() => {
        (async () => {
            try {
                const res = await localStorage.get(HISTORY_KEY);
                const parsed = res ? JSON.parse(res.value) : [];
                setHistory(Array.isArray(parsed) ? parsed : []);
            } catch {
                setHistory([]);
            } finally {
                setHistoryLoaded(true);
            }
        })();
    }, []);

    const persistHistory = useCallback(async (list: HistoryEntry[]) => {
        try {
            await localStorage.set(HISTORY_KEY, JSON.stringify(list));
        } catch (e) {
            console.error("Could not save watch history", e);
        }
    }, []);

    const markWatched = useCallback(
        (item: ReelItem | undefined) => {
            if (!item) return;
            const id = pick(item, ["id", "contentId", "videoId"]);
            if (id === undefined) return;
            setHistory((prev) => {
                const withoutDup = prev.filter((h) => h.id !== id);
                const next: HistoryEntry[] = [
                    ...withoutDup,
                    {
                        id,
                        title: pick(item, ["title", "name"], "Untitled"),
                        thumbnail: pick(item, ["thumbnailUrl", "thumbnail", "coverUrl", "coverImage"]),
                        watchedAt: Date.now(),
                    },
                ];
                const trimmed = next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next;
                persistHistory(trimmed);
                return trimmed;
            });
        },
        [persistHistory]
    );

    // ---------------------------------------------------------------------
    // Fetch reels from the content API
    // ---------------------------------------------------------------------
    const fetchVideos = useCallback(async (page: number, watchedIds: (string | number)[]) => {
        setLoading(true);
        setError(null);
        try {
            const url = `${API_URL}?pageNumber=${page}&pageSize=${PAGE_SIZE}&sortingColumn=id&direction=ASC`;
            const body = watchedIds.length > 0 ? [{ key: "ID_NOT_IN", value: watchedIds.join(",") }] : [];
            const res = await fetch(url, {
                method: "POST",
                headers: {
                    accept: "application/json",
                    "DEVICE-TYPE": "Web",
                    VER: "1",
                    Authorization: `Bearer ${AUTH_TOKEN}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(body),
            });

            if (!res.ok) throw new Error(`Request failed with status ${res.status}`);
            const data = await res.json();
            const pageable = pick(data.responseObject, ["data"], data.responseObject);
            const arr: ReelItem[] = Array.isArray(pageable?.content)
                ? pageable?.content
                : Array.isArray(pageable?.content)
                    ? pageable.content
                    : Array.isArray(data?.content)
                        ? data.content
                        : Array.isArray(data?.items)
                            ? data.items
                            : [];
            // console.log(arr);
            setVideos((prev) => (page === 1 ? arr : [...prev, ...arr]));
            console.log(videos);
            const lastFlag = pick(pageable, ["last"]);
            setHasMore(typeof lastFlag === "boolean" ? !lastFlag : arr.length === PAGE_SIZE);
        } catch (e: any) {
            setError(e?.message || "Reels load nahi ho paye, please retry karein.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (historyLoaded) {
            fetchVideos(1, history.map((h) => h.id));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [historyLoaded]);

    useEffect(() => {
        if (!historyLoaded || loading) return;
        if (hasMore && videos.length - currentIndex <= 2) {
            const next = pageNumber + 1;
            setPageNumber(next);
            fetchVideos(next, history.map((h) => h.id));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentIndex, videos.length]);

    const currentVideo = videos[currentIndex];
    const videoUrl = pick(
        currentVideo,
        ["videoUrl", "url", "contentUrl", "videoLink", "mediaUrl"],
        "https://www.w3schools.com/html/mov_bbb.mp4"
    );
    const title = pick(currentVideo, ["title"], "Untitled");
    const description = pick(currentVideo, ["description"]);
    const showDescription = description && description !== title;
    const username = pick(currentVideo, ["username", "userName", "author", "handle"], "dloop_official");

    // ---------------------------------------------------------------------
    // Player behaviour
    // ---------------------------------------------------------------------
    useEffect(() => {
        const t = setTimeout(() => setShowSwipeHint(false), 3200);
        return () => clearTimeout(t);
    }, []);

    useEffect(() => {
        const v = videoRef.current;
        if (!v) return;
        const onTime = () => {
            if (!v.duration) return;
            setProgress(v.currentTime / v.duration);
            setCurrent(Math.floor(v.currentTime));
            setDuration(Math.floor(v.duration));
        };
        v.addEventListener("timeupdate", onTime);
        return () => v.removeEventListener("timeupdate", onTime);
    }, [currentIndex]);

    useEffect(() => {
        const v = videoRef.current;
        if (!v) return;
        v.muted = !soundOn;
    }, [soundOn]);

    // reset + autoplay every time the active reel changes
    useEffect(() => {
        const v = videoRef.current;
        if (!v) return;
        setProgress(0);
        setCurrent(0);
        setPlaying(true);
        setVideoAspect("unknown");
        v.currentTime = 0;
        v.play().catch(() => { });
    }, [currentIndex]);

    useEffect(() => {
        const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener("fullscreenchange", onFsChange);
        return () => document.removeEventListener("fullscreenchange", onFsChange);
    }, []);

    const togglePlay = () => {
        const v = videoRef.current;
        if (!v) return;
        if (playing) v.pause();
        else v.play();
        setPlaying(!playing);
        setShowTapIcon(true);
        setTimeout(() => setShowTapIcon(false), 450);
    };

    const toggleSound = () => setSoundOn((s) => !s);

    const toggleFullscreen = (e: React.MouseEvent) => {
        e.stopPropagation();
        const el = frameRef.current as any;
        if (!el) return;
        if (!document.fullscreenElement) {
            el.requestFullscreen?.().catch(() => { });
        } else {
            document.exitFullscreen?.();
        }
    };

    const onLoadedMetadata = () => {
        const v = videoRef.current;
        if (!v || !v.videoWidth || !v.videoHeight) return;
        setVideoAspect(v.videoWidth >= v.videoHeight ? "landscape" : "portrait");
    };

    const seekBy = (e: React.MouseEvent, seconds: number) => {
        e.stopPropagation();
        const v = videoRef.current;
        if (!v || !v.duration) return;
        v.currentTime = Math.min(Math.max(v.currentTime + seconds, 0), v.duration);
    };

    const seekToClientX = (clientX: number) => {
        const bar = progressBarRef.current;
        const v = videoRef.current;
        if (!bar || !v || !v.duration) return;
        const rect = bar.getBoundingClientRect();
        const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
        v.currentTime = ratio * v.duration;
        setProgress(ratio);
    };

    const onScrubStart = (e: React.MouseEvent | React.TouchEvent) => {
        e.stopPropagation();
        const clientX = "touches" in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
        seekToClientX(clientX);
        const onMove = (ev: MouseEvent | TouchEvent) => {
            const x = "touches" in ev ? ev.touches[0].clientX : (ev as MouseEvent).clientX;
            seekToClientX(x);
        };
        const onUp = () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
            window.removeEventListener("touchmove", onMove);
            window.removeEventListener("touchend", onUp);
        };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
        window.addEventListener("touchmove", onMove);
        window.addEventListener("touchend", onUp);
    };

    // ---------------------------------------------------------------------
    // Swipe navigation — drag the stage, snap to next/prev reel with a
    // visible slide animation (this is what makes the swipe actually felt)
    // ---------------------------------------------------------------------
    const startDrag = (clientY: number) => {
        dragStartY.current = clientY;
        containerHeightRef.current = stageRef.current?.getBoundingClientRect().height || window.innerHeight;
        setIsDragging(true);
        setAnimatingSwipe(false);
    };

    const moveDrag = (clientY: number) => {
        if (dragStartY.current === null) return;
        const delta = clientY - dragStartY.current;
        // rubber-band resistance at the very first / very last reel
        const atStart = currentIndex === 0 && delta > 0;
        const atEnd = currentIndex >= videos.length - 1 && delta < 0;
        setDragPx(atStart || atEnd ? delta * 0.35 : delta);
    };

    const endDrag = () => {
        if (dragStartY.current === null) return;
        const delta = dragPx;
        dragStartY.current = null;
        setIsDragging(false);

        // a tiny movement counts as a tap, not a swipe -> toggle play/pause
        if (Math.abs(delta) < 8) {
            setDragPx(0);
            togglePlay();
            return;
        }

        const h = containerHeightRef.current || 1;
        const threshold = Math.min(h * 0.16, 90);
        setAnimatingSwipe(true);

        if (delta <= -threshold && currentIndex < videos.length - 1) {
            pendingIndexRef.current = currentIndex + 1;
            setDragPx(-h);
        } else if (delta >= threshold && currentIndex > 0) {
            pendingIndexRef.current = currentIndex - 1;
            setDragPx(h);
        } else {
            pendingIndexRef.current = null;
            setDragPx(0);
        }
    };

    const onStageTransitionEnd = () => {
        if (!animatingSwipe) return;
        setAnimatingSwipe(false);
        const pending = pendingIndexRef.current;
        pendingIndexRef.current = null;
        if (pending !== null) {
            if (pending > currentIndex && currentVideo) markWatched(currentVideo);
            setCurrentIndex(pending);
        }
        setDragPx(0);
    };

    const onTouchStart = (e: React.TouchEvent) => startDrag(e.touches[0].clientY);
    const onTouchMove = (e: React.TouchEvent) => moveDrag(e.touches[0].clientY);
    const onTouchEnd = () => endDrag();

    const onMouseDown = (e: React.MouseEvent) => {
        startDrag(e.clientY);
        const onMove = (ev: MouseEvent) => moveDrag(ev.clientY);
        const onUp = () => {
            endDrag();
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
        };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
    };

    const onWheel = (e: React.WheelEvent) => {
        if (animatingSwipe || Math.abs(e.deltaY) < 30) return;
        if (e.deltaY > 0 && currentIndex < videos.length - 1) {
            if (currentVideo) markWatched(currentVideo);
            setCurrentIndex((i) => i + 1);
        } else if (e.deltaY < 0 && currentIndex > 0) {
            setCurrentIndex((i) => i - 1);
        }
    };

    const fmt = (s: number) => {
        const m = Math.floor(s / 60);
        const sec = Math.floor(s % 60);
        return `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
    };

    const retryLoad = () => {
        setPageNumber(1);
        fetchVideos(1, history.map((h) => h.id));
    };

    const landscapeFullscreenClass =
        "absolute top-1/2 left-1/2 w-[100dvh] h-[100vw] -translate-x-1/2 -translate-y-1/2 rotate-90 object-contain bg-black";
    const videoClass =
        isFullscreen && videoAspect === "landscape"
            ? landscapeFullscreenClass
            : videoAspect === "landscape"
                ? "w-full h-full object-contain bg-black"
                : "w-full h-full object-cover";

    const renderSlot = (idx: number) => {
        if (idx < 0 || idx >= videos.length) return null;
        const item = videos[idx];
        const offset = idx - currentIndex; // -1, 0, 1
        const isCurrent = idx === currentIndex;
        const thumb = pick(item, ["thumbnailUrl", "thumbnail", "coverUrl", "coverImage"]);
        return (
            <div key={idx} className="absolute inset-0" style={{ transform: `translateY(${offset * 100}%)` }}>
                {isCurrent ? (
                    <video
                        key={videoUrl}
                        ref={videoRef}
                        className={videoClass}
                        loop
                        autoPlay
                        playsInline
                        muted={!soundOn}
                        onLoadedMetadata={onLoadedMetadata}
                    >
                        <source src={videoUrl} type="video/mp4" />
                    </video>
                ) : thumb ? (
                    <img src={thumb} alt="" className="w-full h-full object-cover" />
                ) : (
                    <div className="w-full h-full bg-black" />
                )}
            </div>
        );
    };

    return (
        <div className="w-full h-[100dvh] overflow-hidden flex items-center justify-center sm:h-auto sm:overflow-visible sm:block bg-[#050505] sm:py-6">
            {/* Phone frame */}
            <div
                ref={frameRef}
                className={`relative w-full h-[100dvh] ${isFullscreen
                    ? "bg-black"
                    : "sm:w-[380px] sm:h-[820px] sm:rounded-[2.5rem] sm:shadow-[0_0_0_10px_#111,0_20px_60px_rgba(0,0,0,0.6)] sm:mx-auto"
                    } rounded-none overflow-hidden bg-black`}
            >
                {/* ---------- Video stage (drag to swipe) ---------- */}
                <div
                    ref={stageRef}
                    className="absolute inset-0 overflow-hidden"
                    style={{ touchAction: "none" }}
                    onTouchStart={onTouchStart}
                    onTouchMove={onTouchMove}
                    onTouchEnd={onTouchEnd}
                    onMouseDown={onMouseDown}
                    onWheel={onWheel}
                >
                    <div
                        className={`absolute inset-0 ${isDragging ? "" : "transition-transform duration-300 ease-out"}`}
                        style={{ transform: `translateY(${dragPx}px)` }}
                        onTransitionEnd={onStageTransitionEnd}
                    >
                        {renderSlot(currentIndex - 1)}
                        {renderSlot(currentIndex)}
                        {renderSlot(currentIndex + 1)}
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/70 pointer-events-none" />
                </div>

                {/* Loading state */}
                {loading && videos.length === 0 && (
                    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-black/80">
                        <Loader2 className="text-white animate-spin" size={32} />
                        <span className="text-white/70 text-[13px]">Reels load ho rahi hain...</span>
                    </div>
                )}

                {/* Error state */}
                {error && videos.length === 0 && !loading && (
                    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-black/90 px-8 text-center">
                        <span className="text-white/80 text-[14px]">{error}</span>
                        <button
                            onClick={retryLoad}
                            className="flex items-center gap-1.5 bg-[#FF3B30] text-white text-[13px] font-semibold px-4 py-2 rounded-lg"
                        >
                            <RefreshCw size={14} /> Retry
                        </button>
                    </div>
                )}

                {/* Tap play/pause feedback */}
                {showTapIcon && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                        <div className="w-20 h-20 rounded-full bg-black/55 flex items-center justify-center">
                            {playing ? (
                                <Play className="text-white ml-1" size={34} fill="white" />
                            ) : (
                                <Pause className="text-white" size={34} fill="white" />
                            )}
                        </div>
                    </div>
                )}

                {/* ---------- Top ad banner ---------- */}
                {!adTopClosed && (
                    <div className="absolute top-2 left-2 right-2 z-30 bg-[#0d0d0d]/95 border border-white/10 rounded-xl px-2.5 py-2 flex items-center gap-2.5 backdrop-blur-sm">
                        <span className="absolute -top-2 left-2 bg-white/15 text-white/70 text-[9px] font-semibold px-1.5 py-0.5 rounded">
                            Ad
                        </span>
                        <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-[#2E7CF6] to-[#12C2A0] flex items-center justify-center shrink-0">
                            <Activity className="text-white" size={20} strokeWidth={2.2} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <h4 className="text-white font-bold text-[13px] leading-tight truncate">
                                FitPulse — Track Every Run
                            </h4>
                            <p className="text-white/50 text-[11px] truncate">Free workout &amp; step tracker</p>
                        </div>
                        <button className="bg-[#2E7CF6] text-white text-[12px] font-semibold px-3 py-1.5 rounded-lg shrink-0">
                            Get App
                        </button>
                        <button onClick={() => setAdTopClosed(true)} className="text-white/60 shrink-0">
                            <X size={15} />
                        </button>
                    </div>
                )}

                {/* ---------- Swipe hint ---------- */}
                <div
                    className={`absolute left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 text-white z-20 pointer-events-none transition-opacity duration-500 ${adTopClosed ? "top-9" : "top-24"
                        } ${showSwipeHint ? "opacity-100" : "opacity-0"}`}
                >
                    <div className="relative w-8 h-14">
                        <svg className="absolute inset-0 animate-bounce" width="32" height="56" viewBox="0 0 32 56" fill="none">
                            <path
                                d="M16 4 L9 13 M16 4 L23 13"
                                stroke="white"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                            <path
                                d="M16 16 L9 25 M16 16 L23 25"
                                stroke="white"
                                strokeOpacity="0.55"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                            <text x="16" y="48" textAnchor="middle" fontSize="22">
                                🖐️
                            </text>
                        </svg>
                    </div>
                    <span className="text-[13px] font-medium">Swipe up/down</span>
                </div>

                {/* ---------- Top-right controls: fullscreen + history ---------- */}
                <div
                    className="absolute top-2 right-2 z-30 flex flex-col items-end gap-2"
                    style={{ marginTop: adTopClosed ? 0 : 60 }}
                >
                    <button
                        onClick={toggleFullscreen}
                        className="w-9 h-9 rounded-full bg-black/50 flex items-center justify-center text-white active:scale-90 transition-transform"
                        aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                    >
                        {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                    </button>
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            setHistoryOpen(true);
                        }}
                        className="w-9 h-9 rounded-full bg-black/50 flex items-center justify-center text-white active:scale-90 transition-transform"
                        aria-label="Watch history"
                    >
                        <HistoryIcon size={17} />
                    </button>
                </div>

                {/* ---------- Right action rail ---------- */}
                <div className="absolute right-3 bottom-40 z-20 flex flex-col items-center gap-5">
                    <div className="flex flex-col items-center">
                        <div className="w-11 h-11 rounded-full border-2 border-[#FF3B30] bg-black flex items-center justify-center">
                            <span className="text-[#FF3B30] font-extrabold text-lg">D</span>
                        </div>
                        <div className="w-5 h-5 -mt-2 rounded-full bg-[#FF3B30] flex items-center justify-center border-2 border-black">
                            <Plus size={12} className="text-white" strokeWidth={3} />
                        </div>
                    </div>

                    <button
                        onClick={() => setLiked((l) => !l)}
                        className="flex flex-col items-center gap-1 text-white active:scale-90 transition-transform"
                    >
                        <Heart
                            size={30}
                            className={liked ? "text-[#FF3B30]" : "text-white"}
                            fill={liked ? "#FF3B30" : "none"}
                            strokeWidth={liked ? 0 : 1.8}
                        />
                        <span className="text-[13px] font-medium">{liked ? "24.6K" : "24.5K"}</span>
                    </button>

                    <button className="flex flex-col items-center gap-1 text-white active:scale-90 transition-transform">
                        <MessageCircle size={29} strokeWidth={1.8} />
                        <span className="text-[13px] font-medium">450</span>
                    </button>

                    <button className="flex flex-col items-center gap-1 text-white active:scale-90 transition-transform">
                        <Send size={27} strokeWidth={1.8} />
                        <span className="text-[13px] font-medium">Share</span>
                    </button>

                    <button
                        onClick={() => setSaved((s) => !s)}
                        className="flex flex-col items-center gap-1 text-white active:scale-90 transition-transform"
                    >
                        <Bookmark size={27} fill={saved ? "white" : "none"} strokeWidth={1.8} />
                        <span className="text-[13px] font-medium">{saved ? "7.3K" : "7.2K"}</span>
                    </button>

                    <button className="text-white active:scale-90 transition-transform pt-1">
                        <MoreHorizontal size={24} />
                    </button>

                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleSound();
                        }}
                        className="text-white active:scale-90 transition-transform"
                    >
                        {soundOn ? <Volume2 size={24} strokeWidth={1.8} /> : <VolumeX size={24} strokeWidth={1.8} />}
                    </button>
                </div>

                {/* ---------- Middle floating ad ---------- */}
                {!adMidClosed && (
                    <div className="absolute left-2 right-15 z-20 bottom-[10rem] bg-[#0d0d0d]/95 border border-white/10 rounded-xl px-3 py-3 backdrop-blur-sm">
                        <div className="flex items-start gap-3">
                            <div className="w-14 h-14 rounded-lg bg-gradient-to-br from-[#F6602E] to-[#F6B02E] flex items-center justify-center shrink-0">
                                <ShoppingBag className="text-white" size={24} strokeWidth={2} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <span className="inline-block bg-white/15 text-white/70 text-[9px] font-semibold px-1.5 py-0.5 rounded mb-1">
                                    Ad
                                </span>
                                <h4 className="text-white font-bold text-[14px] leading-tight">Flat 50% Off Sneakers</h4>
                                <p className="text-white/50 text-[11.5px] mb-2">Limited time · Free shipping</p>
                                <button className="bg-[#F6602E] text-white text-[12.5px] font-semibold px-3.5 py-1.5 rounded-lg">
                                    Shop Now
                                </button>
                            </div>
                            <button onClick={() => setAdMidClosed(true)} className="text-white/60 shrink-0">
                                <X size={15} />
                            </button>
                        </div>
                    </div>
                )}

                {/* ---------- Bottom info + progress ---------- */}
                <div className="absolute left-0 right-0 bottom-8 z-20 px-4 pointer-events-none">
                    <div className="flex items-center gap-2 mb-2.5">
                        <div className="w-8 h-8 rounded-full border-2 border-[#FF3B30] bg-black flex items-center justify-center">
                            <span className="text-[#FF3B30] font-extrabold text-[13px]">D</span>
                        </div>
                        <span className="text-white font-semibold text-[15px]">@{username}</span>
                        <BadgeCheck size={17} className="text-[#3897F0]" fill="#3897F0" stroke="black" strokeWidth={1.5} />
                    </div>

                    <div className="mb-3">
                        <p className="text-white font-semibold text-[14.5px] leading-snug">{title}</p>
                        {showDescription && <p className="text-white/80 text-[13px] leading-snug mt-1">{description}</p>}
                    </div>

                    {/* fullscreen seek controls: rewind / play-pause / forward */}
                    {isFullscreen && (
                        <div className="flex items-center justify-center gap-6 mb-3 pointer-events-auto">
                            <button
                                onClick={(e) => seekBy(e, -10)}
                                className="flex flex-col items-center text-white active:scale-90 transition-transform"
                            >
                                <RotateCcw size={22} />
                                <span className="text-[10px] font-medium mt-0.5">10s</span>
                            </button>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    togglePlay();
                                }}
                                className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center text-white active:scale-90 transition-transform"
                            >
                                {playing ? <Pause size={20} fill="white" /> : <Play size={20} className="ml-0.5" fill="white" />}
                            </button>
                            <button
                                onClick={(e) => seekBy(e, 10)}
                                className="flex flex-col items-center text-white active:scale-90 transition-transform"
                            >
                                <RotateCw size={22} />
                                <span className="text-[10px] font-medium mt-0.5">10s</span>
                            </button>
                        </div>
                    )}

                    <div className="flex items-center gap-2 pointer-events-auto">
                        <div
                            ref={progressBarRef}
                            onMouseDown={isFullscreen ? onScrubStart : undefined}
                            onTouchStart={isFullscreen ? onScrubStart : undefined}
                            className={`flex-1 ${isFullscreen ? "h-2" : "h-[3px]"} rounded-full bg-white/30 overflow-hidden relative`}
                        >
                            <div
                                className="h-full bg-[#FF3B30] rounded-full"
                                style={{ width: `${Math.min(progress, 1) * 100}%` }}
                            />
                            {isFullscreen && (
                                <div
                                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow"
                                    style={{ left: `${Math.min(progress, 1) * 100}%` }}
                                />
                            )}
                        </div>
                        <span className="text-white/85 text-[12px] font-medium shrink-0 tabular-nums">
                            {fmt(current)} / {fmt(duration)}
                        </span>
                    </div>
                </div>

                {/* ---------- Bottom ad banner ---------- */}
                {/* {!adBottomClosed && !isFullscreen && (
                    <div className="absolute left-0 right-0 bottom-0 z-20 bg-[#0d0d0d] border-t border-white/10 px-4 pt-3 pb-5">
                        <div className="flex items-center gap-3">
                            <div className="flex-1">
                                <span className="inline-block bg-white/15 text-white/70 text-[10px] font-semibold px-1.5 py-0.5 rounded mb-1.5">
                                    Ad
                                </span>
                                <h4 className="text-white font-bold text-[15px] leading-tight">Build Your Dream Website</h4>
                                <p className="text-white/50 text-[12.5px] mb-2.5">Premium Domains &amp; Hosting</p>
                                <button className="bg-[#FF3B30] text-white text-[13px] font-semibold px-4 py-1.5 rounded-lg">
                                    Learn More
                                </button>
                            </div>

                            <div className="relative w-20 h-16 shrink-0">
                                <div className="absolute inset-0 bg-[#1a1a1a] rounded-md border border-white/10 flex flex-col p-1.5 gap-1">
                                    <div className="w-full h-1 bg-white/20 rounded-full" />
                                    <div className="w-2/3 h-1 bg-white/20 rounded-full" />
                                    <div className="w-1/2 h-1 bg-white/10 rounded-full" />
                                </div>
                                <span className="absolute -bottom-1 left-0 bg-[#5B2FE8] text-white text-[9px] font-bold px-1 rounded">
                                    .com
                                </span>
                                <span className="absolute -bottom-1 left-8 bg-[#1DA1F2] text-white text-[9px] font-bold px-1 rounded">
                                    .net
                                </span>
                                <span className="absolute -bottom-1 right-0 bg-[#2ECC71] text-white text-[9px] font-bold px-1 rounded">
                                    .in
                                </span>
                            </div>

                            <button
                                onClick={() => setAdBottomClosed(true)}
                                className="w-7 h-7 rounded-full border border-white/30 flex items-center justify-center text-white shrink-0"
                            >
                                <X size={14} />
                            </button>
                        </div>
                    </div>
                )} */}

                {/* ---------- Watch history panel ---------- */}
                {historyOpen && (
                    <div className="absolute inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col">
                        <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
                            <h3 className="text-white font-bold text-[16px]">
                                Watch History{" "}
                                <span className="text-white/50 font-medium text-[13px]">
                                    ({history.length}/{HISTORY_LIMIT})
                                </span>
                            </h3>
                            <button
                                onClick={() => setHistoryOpen(false)}
                                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto px-4 py-3">
                            {history.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
                                    <HistoryIcon className="text-white/30" size={36} />
                                    <p className="text-white/50 text-[13px]">
                                        Abhi tak koi reel watch nahi hui. Jaise hi aap swipe karenge, yahan dikhne lagegi.
                                    </p>
                                </div>
                            ) : (
                                <div className="flex flex-col gap-2">
                                    {[...history]
                                        .sort((a, b) => b.watchedAt - a.watchedAt)
                                        .map((h) => (
                                            <div
                                                key={`${h.id}-${h.watchedAt}`}
                                                className="flex items-center gap-3 bg-white/5 rounded-xl px-3 py-2.5"
                                            >
                                                <div className="w-11 h-11 rounded-lg bg-white/10 flex items-center justify-center overflow-hidden shrink-0">
                                                    {h.thumbnail ? (
                                                        <img src={h.thumbnail} alt="" className="w-full h-full object-cover" />
                                                    ) : (
                                                        <Play className="text-white/40" size={16} />
                                                    )}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-white text-[13.5px] font-medium truncate">{h.title}</p>
                                                    <p className="text-white/40 text-[11.5px]">{timeAgo(h.watchedAt)}</p>
                                                </div>
                                            </div>
                                        ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default ReelsScreen;