const localPerformance = (id, title) => ({
  id,
  title,
  src: `/media/performances/${id}.mp4`,
  poster: `/media/performances/${id}.jpg`,
  hu: "Énekes részlet",
  en: "Vocal performance excerpt",
});

export const performanceGroups = [
  {
    id: "orokzoldek",
    hu: "Örökzöldek és popslágerek",
    en: "Evergreens and pop favourites",
    visibleCount: 6,
    videos: [
      { id: "XtYOz-wmOIk", title: "Stand By Me", hu: "Ben E. King · Akusztikus részlet", en: "Ben E. King · Acoustic excerpt" },
      { id: "t2cxm6nhKaE", title: "Hero", hu: "Enrique Iglesias · Akusztikus részlet", en: "Enrique Iglesias · Acoustic excerpt" },
      { id: "I1tJo5GW1Qs", title: "Delilah", hu: "Tom Jones · Feldolgozás", en: "Tom Jones · Cover" },
      { id: "X5nPlih2zTU", title: "Yesterday", hu: "The Beatles · Feldolgozás", en: "The Beatles · Cover" },
      { id: "grixDWxlOGs", title: "Sweet Child o’ Mine", hu: "Guns N’ Roses · Akusztikus részlet", en: "Guns N’ Roses · Acoustic excerpt" },
      { id: "kTYjnW1Udmo", title: "House of the Rising Sun", hu: "Akusztikus részlet", en: "Acoustic excerpt" },
    ],
  },
  {
    id: "klasszikusok",
    visibleCount: 6,
    hu: "Klasszikus dallamok",
    en: "Classical and theatre favourites",
    videos: [
      { id: "OsEl7PvRveE", title: "Parla più piano", hu: "A Keresztapa főcímdala", en: "Title song from The Godfather" },
      { id: "MLOQ-WfCqtM", title: "Amor ti vieta", hu: "Ének és saját zongorakíséret", en: "Voice and self-accompanied piano" },
      localPerformance("vagyom-egy", "Vágyom egy nő után"),
      localPerformance("janos-vitez", "János vitéz – részlet"),
      localPerformance("hej-cigany", "Hej, cigány!"),
      { id: "NnXtoJGFHDM", title: "Oly távol vagy tőlem", hu: "István, a király · Részlet", en: "István, a király · Excerpt" },
    ],
  },
  {
    id: "sajat-dalok",
    visibleCount: 5,
    streamingCard: true,
    hu: "Saját dalok",
    en: "Original songs",
    videos: [
      { id: "N1f6MujK9gc", title: "Like an Ember", hu: "Saját dal · Zongorás részlet", en: "Original song · Piano excerpt" },
      { id: "MmL790v1O1M", title: "You Become My Only", hu: "Saját dal · Akusztikus részlet", en: "Original song · Acoustic excerpt" },
      { id: "Xw0uunNmol0", title: "Cold Urban Sighs", hu: "Saját dal · Énekes részlet", en: "Original song · Vocal excerpt" },
      { ...localPerformance("my-burning-devotion", "My Burning Devotion"), hu: "Saját dal · Énekes részlet", en: "Original song · Vocal excerpt" },
      { id: "K0-WxhLEquQ", title: "Éden Park", hu: "Saját dal · Akusztikus részlet", en: "Original song · Acoustic excerpt" },
    ],
  },
];
