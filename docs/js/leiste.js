// Die schwebende Leiste zeigt, in welchem Abschnitt man gerade ist.

export function leisteBeobachten() {
  const verweise = [...document.querySelectorAll(".leiste a")];
  const ziele = verweise.map((verweis) => document.querySelector(verweis.hash));
  let wartet = false;

  function markieren() {
    wartet = false;
    // Der letzte Abschnitt, der schon über die Mitte des Fensters reicht.
    const mitte = innerHeight * 0.45;
    let aktiv = 0;
    ziele.forEach((ziel, i) => {
      if (ziel.getBoundingClientRect().top <= mitte) aktiv = i;
    });
    verweise.forEach((verweis, i) => {
      if (i === aktiv) verweis.setAttribute("aria-current", "true");
      else verweis.removeAttribute("aria-current");
    });
  }

  const spaeter = () => {
    if (wartet) return;
    wartet = true;
    requestAnimationFrame(markieren);
  };
  addEventListener("scroll", spaeter, { passive: true });
  addEventListener("resize", spaeter);
  markieren();
}
