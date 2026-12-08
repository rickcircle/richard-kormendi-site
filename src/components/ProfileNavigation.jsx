import { useEffect, useRef, useState } from "react";

const sections = [
  { id: "eleje", hu: "Bemutatkozás", en: "Introduction" },
  { id: "videok", hu: "Zenei ízelítő", en: "Music highlights" },
  { id: "fellepes", hu: "Fellépés", en: "Bookings" },
  { id: "videoklipek", hu: "Videóklipek", en: "Music videos" },
  { id: "sajto", hu: "Sajtó", en: "Press" },
  { id: "fotok", hu: "Fotók", en: "Photos" },
  { id: "kapcsolat", hu: "Kapcsolat", en: "Contact" },
];

export default function ProfileNavigation({ hu }) {
  const [active, setActive] = useState("eleje");
  const nav = useRef(null);
  const links = useRef({});

  useEffect(() => {
    let frame = null;
    const update = () => {
      frame = null;
      const threshold = nav.current.getBoundingClientRect().bottom + 48;
      let current = "eleje";
      for (const section of sections.slice(1)) {
        if (document.getElementById(section.id)?.getBoundingClientRect().top <= threshold) current = section.id;
      }
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4) current = "kapcsolat";
      setActive(current);
    };
    const schedule = () => { if (frame === null) frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const item = links.current[active];
    const list = item?.parentElement;
    if (!list) return;
    const left = item.offsetLeft - list.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
    list.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [active]);

  return (
    <nav ref={nav} className="epk-topnav" aria-label={hu ? "Az oldal tartalma" : "On this page"}>
      <div className="epk-topnav-links">
        {sections.map(section => (
          <a key={section.id} ref={element => { links.current[section.id] = element; }}
            href={`#${section.id}`} aria-current={active === section.id ? "location" : undefined}>
            {hu ? section.hu : section.en}
          </a>
        ))}
      </div>
    </nav>
  );
}
