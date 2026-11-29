"use client";

import { useEffect, useRef } from "react";
import { Star } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";
import { ensureGsap, gsap } from "./gsapClient";

export default function LuxeTestimonials({ testimonials }) {
  const sectionRef = useRef(null);
  const items = testimonials?.items?.length ? testimonials.items : [];

  useEffect(() => {
    ensureGsap();
    const ctx = gsap.context(() => {
      gsap.from(".luxe-quote-card", {
        y: 50,
        opacity: 0,
        stagger: 0.15,
        duration: 0.8,
        scrollTrigger: { trigger: sectionRef.current, start: "top 80%" },
      });
    }, sectionRef);
    return () => ctx.revert();
  }, []);

  return (
    <section id="testimonials" ref={sectionRef} className="relative z-10 px-4 py-24 sm:px-6 sm:py-32">
      <div className="mx-auto max-w-6xl">
        <div className="mb-12 text-center">
          <p className="luxe-label mb-2">Testimonials</p>
          <h2 className="luxe-display text-3xl font-bold text-stone-900 sm:text-4xl">
            {testimonials?.title || "Loved by serious traders"}
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {items.slice(0, 3).map((item, i) => (
            <blockquote key={i} className="luxe-quote-card luxe-card--elevated luxe-card rounded-3xl p-8">
              <div className="mb-4 flex gap-0.5">
                {[...Array(5)].map((_, j) => (
                  <Star key={j} className="size-4 fill-amber-400 text-amber-400" />
                ))}
              </div>
              <p className="mb-6 text-sm leading-relaxed text-stone-600 sm:text-base">
                &ldquo;{item.content}&rdquo;
              </p>
              <footer className="flex items-center gap-3 border-t border-stone-100 pt-5">
                {item.avatar && (
                  <img src={getImageUrl(item.avatar)} alt="" className="size-11 rounded-full object-cover ring-2 ring-stone-100" />
                )}
                <div>
                  <p className="text-sm font-semibold text-stone-900">{item.name}</p>
                  <p className="text-xs text-stone-400">{item.role}</p>
                </div>
              </footer>
            </blockquote>
          ))}
        </div>
      </div>
    </section>
  );
}
