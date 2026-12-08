import { Play } from "lucide-react";

export default function VideoCard({ video, hu, playing, onPlay, compact = false, titleTag: Title = "h3" }) {
  const { id, title, credit, src, poster } = video;
  const thumbnail = (
    <>
      <img src={poster ?? `https://i.ytimg.com/vi/${id}/${video.featured ? "maxresdefault" : "hqdefault"}.jpg`} alt="" loading="lazy" />
      <span aria-hidden="true">▶</span>
    </>
  );
  return (
    <article className={`epk-card epk-video${video.featured ? " epk-video-featured" : ""}${compact ? " epk-performance-card" : ""}${playing ? " is-playing" : ""}`}>
      <div className="epk-video-frame">
        {playing && src ? (
          <video src={src} poster={poster} controls autoPlay playsInline aria-label={title} />
        ) : playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`}
            title={title}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <button type="button" onClick={onPlay} aria-label={`${hu ? "Lejátszás" : "Play"} – ${title}`}>
            {thumbnail}
          </button>
        )}
      </div>
      <div className="epk-card-copy epk-video-copy">
        <Title>{title}</Title>
        <div className="epk-video-details">
          <p>{hu ? video.hu : video.en}</p>
          {credit && <p className="epk-video-credit">{hu ? credit.hu : credit.en}</p>}
        </div>
        <button className="epk-video-link" type="button" onClick={onPlay} disabled={playing} aria-label={`${hu ? "Lejátszás" : "Play"} – ${title}`}>
          <Play size={15} aria-hidden="true" />
          <span>{playing ? (hu ? "Lejátszó megnyitva" : "Player open") : (hu ? "Lejátszás itt" : "Play here")}</span>
        </button>
      </div>
    </article>
  );
}
