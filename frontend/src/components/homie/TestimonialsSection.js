"use client";

import { useEffect, useRef, useState } from "react";
import { getImageUrl } from "@/lib/imageUrl";
import { useInView, useLiteMode } from "@/hooks/useInView";
import ScrollReveal from "./reactbits/ScrollReveal";

function TestimonialCard({ testimonial }) {
  const avatar = getImageUrl(testimonial.avatar);
  return (
    <div className="h-full w-full shrink-0 rounded-2xl border border-white/8 bg-zinc-900/80 p-5 backdrop-blur-sm sm:w-[400px] sm:p-6">
      <div className="mb-5 flex items-start gap-4">
        {avatar ? (
          <img src={avatar} alt={testimonial.name} className="size-12 shrink-0 rounded-full object-cover ring-2 ring-white/10" />
        ) : (
          <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/5 text-sm font-semibold text-zinc-400 ring-2 ring-white/5">
            {(testimonial.name || "?").slice(0, 1)}
          </div>
        )}
        <p className="flex-1 text-base leading-relaxed text-zinc-300 sm:text-lg">&ldquo;{testimonial.content}&rdquo;</p>
      </div>
      <div>
        <p className="text-sm font-bold text-white">{testimonial.name}</p>
        <p className="text-xs text-zinc-500">{testimonial.role}</p>
      </div>
    </div>
  );
}

export default function TestimonialsSection({ testimonials }) {
  const lite = useLiteMode();
  const { ref: sectionRef, inView } = useInView({ rootMargin: "120px" });
  const [isInitialized, setIsInitialized] = useState(false);
  const scrollRef = useRef(null);
  const scrollRef2 = useRef(null);
  const items = testimonials?.items || [];
  const row1 = [...items, ...items, ...items];
  const row2 = [...[...items].reverse(), ...[...items].reverse(), ...[...items].reverse()];

  useEffect(() => {
    const timer = setTimeout(() => {
      if (scrollRef2.current) scrollRef2.current.scrollLeft = scrollRef2.current.scrollWidth / 3;
      setIsInitialized(true);
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (lite || !isInitialized || !inView || !scrollRef.current) return;
    const scrollContainer = scrollRef.current;
    let animationFrameId;
    let isActive = true;
    const scroll = () => {
      if (!isActive || !scrollContainer) return;
      scrollContainer.scrollLeft += 0.6;
      const maxScroll = scrollContainer.scrollWidth / 3;
      if (scrollContainer.scrollLeft >= maxScroll) scrollContainer.scrollLeft = 0;
      animationFrameId = requestAnimationFrame(scroll);
    };
    animationFrameId = requestAnimationFrame(scroll);
    return () => {
      isActive = false;
      cancelAnimationFrame(animationFrameId);
    };
  }, [isInitialized, inView, lite]);

  useEffect(() => {
    if (lite || !isInitialized || !inView || !scrollRef2.current) return;
    const scrollContainer = scrollRef2.current;
    let animationFrameId;
    let isActive = true;
    const scroll = () => {
      if (!isActive || !scrollContainer) return;
      scrollContainer.scrollLeft -= 0.6;
      if (scrollContainer.scrollLeft <= 0) scrollContainer.scrollLeft = scrollContainer.scrollWidth / 3;
      animationFrameId = requestAnimationFrame(scroll);
    };
    animationFrameId = requestAnimationFrame(scroll);
    return () => {
      isActive = false;
      cancelAnimationFrame(animationFrameId);
    };
  }, [isInitialized, inView, lite]);

  if (items.length === 0) return null;

  if (lite) {
    return (
      <section id="testimonials" ref={sectionRef} className="homie-deferred-section bg-[#050508] px-6 py-24 md:py-32">
        <div className="mx-auto max-w-7xl">
          <ScrollReveal className="mb-14 text-center md:mb-16">
            <h2 className="font-serif text-4xl leading-tight font-normal text-white md:text-5xl">
              {testimonials?.title || "What traders say about us"}
            </h2>
          </ScrollReveal>
          <div className="grid gap-5 sm:grid-cols-2">
            {items.slice(0, 4).map((t, index) => (
              <TestimonialCard key={index} testimonial={t} />
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="testimonials" ref={sectionRef} className="homie-deferred-section bg-[#050508] px-6 py-24 md:py-32">
      <div className="mx-auto max-w-7xl">
        <ScrollReveal className="mb-14 text-center md:mb-16">
          <h2 className="font-serif text-4xl leading-tight font-normal text-white md:text-5xl">
            {testimonials?.title || "What traders say about us"}
          </h2>
        </ScrollReveal>

        <div className="space-y-6">
          <div className="relative">
            <div className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 w-20 bg-gradient-to-r from-[#050508] to-transparent sm:w-32" />
            <div className="pointer-events-none absolute top-0 right-0 bottom-0 z-10 w-20 bg-gradient-to-l from-[#050508] to-transparent sm:w-32" />
            <div ref={scrollRef} className="flex gap-5 overflow-x-hidden">
              {row1.map((t, index) => (
                <TestimonialCard key={index} testimonial={t} />
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 w-20 bg-gradient-to-r from-[#050508] to-transparent sm:w-32" />
            <div className="pointer-events-none absolute top-0 right-0 bottom-0 z-10 w-20 bg-gradient-to-l from-[#050508] to-transparent sm:w-32" />
            <div ref={scrollRef2} className="flex gap-5 overflow-x-hidden">
              {row2.map((t, index) => (
                <TestimonialCard key={index} testimonial={t} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
