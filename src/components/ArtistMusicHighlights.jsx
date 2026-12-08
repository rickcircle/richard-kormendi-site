import { performanceGroups } from "../data/artistPerformances";
import VideoCard from "./VideoCard";

export default function ArtistMusicHighlights({ hu, playing, onPlay }) {
  return (
    <section id="videok" className="epk-section epk-music-highlights" aria-labelledby="epk-video-heading">
      <div className="epk-wrap">
        <h2 id="epk-video-heading">{hu ? "Zenei ízelítő" : "Music highlights"}</h2>
        <nav className="epk-music-nav" aria-label={hu ? "Zenei kategóriák" : "Music categories"}>
          {performanceGroups.map(group => (
            <a key={group.id} href={`#${group.id}`}>{hu ? group.hu : group.en}</a>
          ))}
        </nav>
        {performanceGroups.map(group => (
          <section className="epk-music-group" id={group.id} key={group.id} aria-labelledby={`${group.id}-heading`}>
            <h3 id={`${group.id}-heading`}>{hu ? group.hu : group.en}</h3>
            <div className="epk-performance-grid">
              {group.videos.slice(0, group.visibleCount ?? 3).map(video => (
                <VideoCard key={video.id} video={video} hu={hu} compact titleTag="h4"
                  playing={playing === video.id} onPlay={() => onPlay(video)} />
              ))}
            </div>
            {group.videos.length > (group.visibleCount ?? 3) && <details className="epk-more" onToggle={event => {
              if (!event.currentTarget.open && group.videos.slice(group.visibleCount ?? 3).some(video => video.id === playing)) onPlay(null);
            }}>
              <summary>{hu ? "További részletek" : "More performances"} ({group.videos.length - (group.visibleCount ?? 3)})</summary>
              <div className="epk-performance-grid">
                {group.videos.slice(group.visibleCount ?? 3).map(video => (
                  <VideoCard key={video.id} video={video} hu={hu} compact titleTag="h4"
                    playing={playing === video.id} onPlay={() => onPlay(video)} />
                ))}
              </div>
            </details>}
          </section>
        ))}
      </div>
    </section>
  );
}
