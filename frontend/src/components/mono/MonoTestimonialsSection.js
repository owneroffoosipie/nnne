"use client";

import { getImageUrl } from "@/lib/imageUrl";

export default function MonoTestimonialsSection({ testimonials }) {
  const items = testimonials?.items?.length ? testimonials.items : [];
  const featured = items[0];
  const bgImage = featured?.avatar
    ? getImageUrl(featured.avatar)
    : "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1600&q=80";

  return (
    <section id="testimonials" className="bg-white">
      <div className="relative aspect-[16/9] w-full overflow-hidden md:aspect-[21/9]">
        <img src={bgImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10" />
        <div className="absolute inset-0 flex items-end justify-center px-6 pb-16 md:pb-24">
          <blockquote className="max-w-3xl text-center">
            <p className="text-xl leading-relaxed font-medium text-white md:text-2xl lg:text-3xl">
              &ldquo;{featured?.content || "NIFTY options and equity in one wallet — finally no juggling between apps."}&rdquo;
            </p>
            <footer className="mt-6 text-sm tracking-[0.15em] text-white/70 uppercase">
              {featured?.name || "Rahul M."} · {featured?.role || "Options trader"}
            </footer>
          </blockquote>
        </div>
      </div>

      {items.length > 1 && (
        <div className="grid gap-px bg-[#E5E5E5] md:grid-cols-3">
          {items.slice(1, 4).map((item, i) => (
            <article key={i} className="bg-white p-8 md:p-10">
              <p className="text-base leading-relaxed text-[#0A0A0A]">&ldquo;{item.content}&rdquo;</p>
              <p className="mt-4 text-xs font-medium tracking-[0.15em] text-[#737373] uppercase">
                {item.name} · {item.role}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
