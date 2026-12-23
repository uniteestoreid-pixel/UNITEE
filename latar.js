/* Latar ornamen UNITEE: jersey, kaos, pena desain, PC, keyboard, dan apparel lain. */
(() => {
  const ikon = [
    '<path d="M15 6 6 11v10l6 1v20h24V22l6-1V11l-9-5-9 9z"/><path d="M21 24h6v12"/>',
    '<path d="M17 7 4 14l4 10 5-2v19h22V22l5 2 4-10-13-7c-2 7-12 7-14 0z"/>',
    '<path d="M24 4 36 26 29 36H19L12 26zM24 4v20"/><circle cx="24" cy="27" r="3"/><path d="M17 37h14v7H17z"/>',
    '<path d="M5 8h38v26H5zM19 34l-2 8m12-8 2 8M13 42h22"/>',
    '<path d="M3 13h42v23H3zM9 20h2m6 0h2m6 0h2m6 0h2m6 0h1M9 26h2m6 0h2m6 0h2m6 0h2m6 0h1M14 31h20"/>',
    '<path d="M16 16c0-16 16-16 16 0L44 22l-3 17-6-2v7H13v-7l-6 2-3-17zM16 16l8 7 8-7M17 34h14"/>',
    '<path d="M8 30c0-24 30-24 30 0zM38 30h7c0 7-12 7-18 0M23 12v-3"/>',
    '<path d="M17 6 6 12 3 40h8l1-16v20h24V24l1 16h8l-3-28-11-6-7 6zM24 12v32"/>',
    '<path d="M13 6h22l5 38H29l-5-24-5 24H8zM13 12h22"/>',
    '<path d="M11 14h26v28H11zM18 14V6h12v8M17 20v16m7-16v16m7-16v16M15 42v3m18-3v3"/>'
  ];

  if (document.getElementById("latar-ornamen")) return;

  const wadah = document.createElement("div");
  wadah.id = "latar-ornamen";
  wadah.setAttribute("aria-hidden", "true");
  wadah.innerHTML = Array.from({ length: 24 }, (_, i) => {
    const kiri = (i % 4) * 25 + 4 + (Math.floor(i / 4) % 2) * 12;
    const atas = Math.floor(i / 4) * 16.5 + 3;
    const warna = i % 3 === 2 ? "#111111" : "#c8102e";
    return `<svg viewBox="0 0 48 48" style="left:${kiri}%;top:${atas}%;animation-delay:-${i * 1.3}s;color:${warna}">${ikon[(i * 3) % ikon.length]}</svg>`;
  }).join("");

  document.body.prepend(wadah);

  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.addEventListener("pointermove", event => {
      const x = (event.clientX / window.innerWidth - 0.5) * -24;
      const y = (event.clientY / window.innerHeight - 0.5) * -24;
      wadah.style.translate = x + "px " + y + "px";
    }, { passive: true });
  }
})();
