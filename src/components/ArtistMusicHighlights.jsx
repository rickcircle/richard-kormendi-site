import { performanceGroups } from "../data/artistPerformances";
import VideoCard from "./VideoCard";
import { AudioLines, ArrowUpRight } from "lucide-react";
import { spotifyArtist } from "../data/featuredMusic";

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
              {group.streamingCard && (
                <article className="epk-card epk-video epk-performance-card epk-studio-card">
                  <a href={spotifyArtist} target="_blank" rel="noreferrer" onClick={() => onPlay(null)}
                    aria-label={hu ? "Saját dalaim teljes hangszereléssel – Spotify" : "My fully arranged original songs – Spotify"}>
                    <div className="epk-video-frame epk-studio-art" aria-hidden="true"><AudioLines size={52} /><span>Spotify</span></div>
                    <div className="epk-card-copy epk-video-copy">
                      <h4>{hu ? "Saját dalaim teljes hangszereléssel" : "My songs with full arrangements"}</h4>
                      <div className="epk-video-details"><p>{hu ? "Hallgasd meg a teljes változatokat." : "Listen to the fully arranged recordings."}</p></div>
                      <span className="epk-video-link">{hu ? "Hallgatás a Spotify-on" : "Listen on Spotify"}<ArrowUpRight size={16} aria-hidden="true" /></span>
                    </div>
                  </a>
                </article>
              )}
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
