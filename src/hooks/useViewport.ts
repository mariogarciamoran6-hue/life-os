import { useEffect } from 'react';

/**
 * Teclado virtual en iPhone (Safari / app de pantalla de inicio).
 * Causa del problema: al abrir el teclado, iOS NO reduce el «layout viewport» (100vh, 100dvh, position:fixed
 * siguen midiendo la pantalla entera); solo encoge el «visual viewport» y lo desplaza. Por eso:
 *  - las hojas (formularios) fijas quedaban con el botón Guardar y los últimos campos debajo del teclado,
 *  - la barra inferior fija flotaba sobre el contenido,
 *  - y Safari desplazaba toda la página de golpe para enseñar el campo.
 * Solución: medir el visual viewport y exponerlo como variables CSS (--vvh, --vv-top, --kb). Las hojas se
 * dimensionan con ellas, la barra inferior se oculta con el teclado abierto y el campo activo se centra
 * dentro de su propio contenedor desplazable.
 */
export function useViewport() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = vv ? vv.height : window.innerHeight;
        const top = vv ? vv.offsetTop : 0;
        const kb = Math.max(0, window.innerHeight - h - top);
        root.style.setProperty('--vvh', `${Math.round(h)}px`);
        root.style.setProperty('--vv-top', `${Math.round(top)}px`);
        root.style.setProperty('--kb', `${Math.round(kb)}px`);
        // umbral: la barra de herramientas de Safari cambia ~80 px; el teclado ocupa > 150 px
        root.toggleAttribute('data-kb', kb > 150 || (isEditable(document.activeElement) && isTouch() && kb > 60));
      });
    };
    const isTouch = () => window.matchMedia('(pointer: coarse)').matches;
    const isEditable = (el: Element | null) => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'submit', 'file', 'color'].includes((el as HTMLInputElement).type)) || (el as HTMLElement).isContentEditable);

    /** Mantiene visible el campo activo: lo centra en el área visible si el teclado lo tapa. */
    const reveal = (el: Element | null) => {
      if (!isEditable(el) && el?.tagName !== 'SELECT') return;
      const r = (el as HTMLElement).getBoundingClientRect();
      const visTop = vv ? vv.offsetTop : 0;
      const visBottom = visTop + (vv ? vv.height : window.innerHeight);
      const margin = 24;
      if (r.top < visTop + margin + 56 || r.bottom > visBottom - margin) (el as HTMLElement).scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    };
    let focusTimer = 0;
    const onFocus = (e: FocusEvent) => {
      clearTimeout(focusTimer);
      // esperar a que el teclado termine de abrirse (≈ 300 ms en iOS)
      focusTimer = window.setTimeout(() => reveal(e.target as Element), 320);
      update();
    };
    const onBlur = () => setTimeout(update, 50);
    const onResize = () => {
      update();
      // al cambiar el tamaño (teclado que aparece o la barra de sugerencias), recolocar el campo activo
      clearTimeout(focusTimer);
      focusTimer = window.setTimeout(() => reveal(document.activeElement), 120);
    };

    update();
    vv?.addEventListener('resize', onResize);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', onResize);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    return () => {
      vv?.removeEventListener('resize', onResize);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      cancelAnimationFrame(raf);
      clearTimeout(focusTimer);
    };
  }, []);
}

/** Bloqueo de desplazamiento del fondo que funciona en iOS (overflow:hidden en body no basta). */
let locks = 0;
let savedY = 0;
export function lockScroll(): () => void {
  if (locks++ === 0) {
    savedY = window.scrollY;
    const b = document.body.style;
    b.position = 'fixed';
    b.top = `-${savedY}px`;
    b.left = '0';
    b.right = '0';
    b.width = '100%';
  }
  return () => {
    if (--locks === 0) {
      const b = document.body.style;
      b.position = '';
      b.top = '';
      b.left = '';
      b.right = '';
      b.width = '';
      window.scrollTo(0, savedY);
    }
  };
}
