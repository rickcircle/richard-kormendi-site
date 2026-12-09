import { useEffect, useRef, useState } from "react";
import { Menu, X, Music2 } from "lucide-react";
import { spotifyArtist } from "../data/featuredMusic";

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
  const toggle = useRef(null);
  const [expanded, setExpanded] = useState(false);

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
    if (!expanded) return;
    const dismiss = event => {
      if (!nav.current.contains(event.target)) setExpanded(false);
    };
    const escape = event => {
      if (event.key === "Escape") {
        setExpanded(false);
        toggle.current.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);

  const current = sections.find(section => section.id === active);

  return (
    <nav ref={nav} className={`epk-topnav${expanded ? " is-open" : ""}`} aria-label={hu ? "Az oldal tartalma" : "On this page"}>
      <div className="epk-topnav-inner">
      <div className="epk-nav-socials" role="group" aria-label={hu ? "Zene és közösségi oldalak" : "Music and social links"}>
        <a className="epk-nav-social epk-nav-apple" href="https://music.apple.com/hu/artist/richard-k%C3%B6rmendi/1877841316?l=hu" target="_blank" rel="noreferrer" aria-label="Apple Music" title="Apple Music"><Music2 aria-hidden="true" /></a>
      <a className="epk-nav-social epk-nav-spotify" href={spotifyArtist} target="_blank" rel="noreferrer" aria-label={hu ? "Saját dalaim a Spotify-on" : "My original songs on Spotify"} title={hu ? "Saját dalaim a Spotify-on" : "My original songs on Spotify"}>
        <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#1ed760" /><g fill="none" stroke="#102016" strokeLinecap="round"><path d="M7 12c6-2 12-1.6 18 1.5" strokeWidth="2.5" /><path d="M8 17c5-1.6 10-1.2 15 1.2" strokeWidth="2.1" /><path d="M9 22c4-1.1 8-0.8 12 1" strokeWidth="1.8" /></g></svg>
      </a>
        <a className="epk-nav-social epk-nav-instagram" href="https://www.instagram.com/rickormendi/" target="_blank" rel="noreferrer" aria-label="Instagram" title="Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.4" cy="6.7" r="1" fill="currentColor" stroke="none" /></svg></a>
        <a className="epk-nav-social epk-nav-youtube" href="https://www.youtube.com/@richardkormendi6379" target="_blank" rel="noreferrer" aria-label="YouTube" title="YouTube"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor" /><path d="m10 9 6 3-6 3z" fill="#271116" /></svg></a>
      </div>
      <div className="epk-mobile-nav-bar">
        <span className="epk-mobile-current"><small>{String(sections.indexOf(current) + 1).padStart(2, "0")} / 07</small><strong>{hu ? current.hu : current.en}</strong></span>
        <button ref={toggle} type="button" className="epk-menu-toggle" aria-expanded={expanded} aria-controls="epk-section-links"
          aria-label={expanded ? (hu ? "Menü bezárása" : "Close menu") : (hu ? "Menü megnyitása" : "Open menu")}
          onClick={() => setExpanded(!expanded)}>
          <span>{hu ? current.hu : current.en}</span>{expanded ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
        </button>
      </div>
      <div className="epk-topnav-links" id="epk-section-links">
        {sections.map((section, index) => (
          <a key={section.id} onClick={() => setExpanded(false)}
            href={`#${section.id}`} aria-current={active === section.id ? "location" : undefined}>
            <span className="epk-nav-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><span>{hu ? section.hu : section.en}</span>
          </a>
        ))}
      </div>
      </div>
    </nav>
  );
}
