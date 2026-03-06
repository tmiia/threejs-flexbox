"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import listData from "@/data/listData";

interface ExperienceWindow {
  experience?: {
    sceneManager?: {
      currentScene?: {
        setScrollOffset?: (offset: number) => void;
        toggleDirection?: () => number;
        flexGroup?: { direction: string };
      };
    };
  };
}

export default function List() {
  const [activeTitle, setActiveTitle] = useState<string | null>(null);
  const [direction, setDirection] = useState<"column" | "row">("column");
  const sectionsRef = useRef<(HTMLElement | null)[]>([]);
  const dirRef = useRef<"column" | "row">("column");

  const handleToggleDirection = useCallback(() => {
    const win = window as unknown as ExperienceWindow;
    const scene = win.experience?.sceneManager?.currentScene;
    const idx = scene?.toggleDirection?.() ?? 0;

    const newDir = scene?.flexGroup?.direction;
    if (newDir === "column" || newDir === "row") {
      dirRef.current = newDir;
      setDirection(newDir);
    }

    requestAnimationFrame(() => {
      const section = sectionsRef.current[idx];
      if (section) {
        window.scrollTo({
          left: 0,
          top: section.offsetTop,
          behavior: "instant" as ScrollBehavior,
        });
      }
    });
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const win = window as unknown as ExperienceWindow;
      const scene = win.experience?.sceneManager?.currentScene;
      const offset = window.scrollY;
      scene?.setScrollOffset?.(offset);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = Number(entry.target.getAttribute("data-id"));
            const item = listData.find((d) => d.id === id);
            if (item) setActiveTitle(item.title);
          }
        }
      },
      { threshold: 0.9 }
    );

    for (const section of sectionsRef.current) {
      if (section) observer.observe(section);
    }

    return () => observer.disconnect();
  }, []);

  const isRow = direction === "row";

  return (
    <>
      {/* Toggle direction button */}
      <div
        className="fixed top-2.5 right-2.5 pointer-events-auto"
        style={{ zIndex: 3 }}
      >
        <button
          onClick={handleToggleDirection}
          className="px-4 py-2 bg-foreground/5 backdrop-blur-sm text-foreground text-xs font-medium cursor-pointer"
        >
          {isRow ? "Column" : "Row"}
        </button>
      </div>

      {/* Fixed text overlay */}
      <div
        className="fixed inset-0 pointer-events-none flex items-center justify-end space-x-2.5 pr-2.5"
        style={{ zIndex: 2 }}
      >
        <h2
          className="text-sm font-normal font-geist-mono text-foreground transition-opacity duration-300"
          style={{ opacity: activeTitle ? 1 : 0 }}
        >
          {activeTitle}
        </h2>
        <span className="text-[10px] font-normal font-geist-mono text-foreground transition-opacity duration-300">
          {listData.findIndex((d) => d.title === activeTitle) + 1}
        </span>
      </div>

      {/* Scrollable sections */}
      <div
        className="relative flex flex-col space-y-2.5"
        style={{ zIndex: 0 }}
      >
        {listData.map((item, i) => (
          <section
            key={item.id}
            ref={(el) => {
              sectionsRef.current[i] = el;
            }}
            data-id={item.id}
            className={isRow ? "h-[35vw]" : "h-[80vh]"}
          />
        ))}
      </div>
    </>
  );
}
