import type { Collection } from '../collection';
import type { Ratings } from '../ratings';
import { ALL_ALBUMS } from '../data/albums';
import { decodeBackup, encodeBackup, type Snapshot } from '../backup';
import { installState, onInstallChange, persistence, promptInstall, requestPersistence, type Persistence } from '../pwa';
import { track, yesNo } from '../analytics';
import { href } from '../router';
import { SITE_URL } from './share';
import { h, ransom } from './dom';

const known = new Set(ALL_ALBUMS.map((a) => a.id));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * "App e backup": install the app, keep the data, move it between browsers/devices.
 * A link to /app/#DD1… (made by "Compartilhar link") lands here and offers to import it.
 */
export function renderAppPage(collection: Collection, ratings: Ratings, onImported: () => void): HTMLElement {
  const owned = () => Object.keys(collection.snapshot().entries).filter((id) => known.has(id)).length;

  /* ---------- Install ---------- */
  const install = h('div', { class: 'app__install' });
  const paintInstall = () => {
    const st = installState();
    if (st === 'installed') {
      install.replaceChildren(h('p', { class: 'app__ok' }, '✓ Você está usando o app. Sua coleção fica guardada nele.'));
    } else if (st === 'prompt') {
      install.replaceChildren(
        h('p', {}, 'Instale para abrir pela tela inicial, em tela cheia, mesmo sem internet.'),
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => void promptInstall('app_page') }, '📲 Instalar o app'),
      );
    } else if (st === 'ios') {
      install.replaceChildren(
        h(
          'ol',
          { class: 'app__steps' },
          h('li', {}, 'No Safari, toque em ', h('b', {}, 'Compartilhar'), ' ', h('span', { class: 'app__glyph', 'aria-hidden': 'true' }, '⬆')),
          h('li', {}, 'Escolha ', h('b', {}, 'Adicionar à Tela de Início')),
          h('li', {}, 'Abra o Disk Discovery pelo ícone novo'),
        ),
        h(
          'p',
          { class: 'clip clip--note app__warn' },
          h('b', {}, 'Importante no iPhone: '),
          'o app instalado não enxerga o que você tirou no Safari. Antes de instalar, copie seu código de backup aqui embaixo e cole na mesma página dentro do app.',
        ),
      );
    } else {
      install.replaceChildren(h('p', {}, 'Para instalar, abra o site no Chrome (Android, computador) ou no Safari (iPhone).'));
    }
  };
  const offInstall = onInstallChange(() => (install.isConnected ? paintInstall() : offInstall()));
  paintInstall();

  /* ---------- Data on this device ---------- */
  const stats = h('p', { class: 'app__stats' });
  const persist = h('p', { class: 'app__persist' });
  const paintStats = () => {
    stats.replaceChildren(
      h('b', {}, plural(owned(), 'disco', 'discos')),
      ' · ',
      h('b', {}, plural(collection.pulls, 'pacote aberto', 'pacotes abertos')),
      ' · ',
      h('b', {}, plural(ratings.count, 'nota', 'notas')),
    );
  };
  const paintPersist = (p: Persistence) => {
    const text: Record<Persistence, string> = {
      persistent: '🔒 Armazenamento protegido: o navegador não apaga seus dados para liberar espaço.',
      'best-effort': '⚠️ Armazenamento comum: o navegador pode apagar seus dados se faltar espaço ou após muito tempo sem uso. Instale o app ou guarde um backup.',
      unknown: 'Este navegador não informa se protege os dados. Guarde um backup de vez em quando.',
    };
    persist.replaceChildren(text[p]);
    if (p === 'best-effort') {
      persist.append(
        ' ',
        h('button', { class: 'linklike', type: 'button', onclick: () => void requestPersistence().then(paintPersist) }, 'Pedir proteção'),
      );
    }
  };
  paintStats();
  void persistence().then(paintPersist);

  /* ---------- Export ---------- */
  const codeBox = h('textarea', { class: 'app__code', readonly: true, rows: '3', 'aria-label': 'Seu código de backup', hidden: true });
  const exportMsg = h('p', { class: 'app__msg', role: 'status', 'aria-live': 'polite' });
  const snapshot = (): Snapshot => ({ collection: collection.snapshot(), ratings: ratings.snapshot() });
  const makeCode = async () => {
    const code = await encodeBackup(snapshot());
    codeBox.value = code;
    codeBox.hidden = false;
    return code;
  };
  const doCopy = async () => {
    const code = await makeCode();
    try {
      await navigator.clipboard.writeText(code);
      exportMsg.textContent = 'Código copiado. Cole no outro navegador, no app ou guarde numa nota.';
    } catch {
      codeBox.select();
      exportMsg.textContent = 'Selecione o código acima e copie.';
    }
    track('backup_export', { method: 'copy' });
  };
  const doShare = async () => {
    const url = `${SITE_URL}app/#${await makeCode()}`;
    const data = { title: 'Backup do Disk Discovery', text: 'Meu backup do Disk Discovery (abra para importar):', url };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(url);
        exportMsg.textContent = 'Link copiado. Quem abrir esse link pode importar sua coleção e suas notas.';
      }
      track('backup_export', { method: 'share' });
    } catch {
      /* share sheet dismissed */
    }
  };
  const doFile = async () => {
    const code = await makeCode();
    const a = h('a', {
      href: URL.createObjectURL(new Blob([`Disk Discovery · backup de ${new Date().toLocaleString('pt-BR')}\n\n${code}\n`], { type: 'text/plain' })),
      download: `disk-discovery-backup-${new Date().toISOString().slice(0, 10)}.txt`,
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    exportMsg.textContent = 'Arquivo salvo. Para restaurar, use “Abrir arquivo” aqui embaixo.';
    track('backup_export', { method: 'file' });
  };

  /* ---------- Import ---------- */
  const paste = h('textarea', {
    class: 'app__paste',
    rows: '3',
    placeholder: 'Cole aqui o código (começa com DD1) ou o link do backup',
    'aria-label': 'Código ou link do backup',
  });
  const file = h('input', { type: 'file', accept: '.txt,text/plain', class: 'app__file', 'aria-label': 'Abrir arquivo de backup' });
  const importMsg = h('div', { class: 'app__msg', role: 'status', 'aria-live': 'polite' });

  const preview = async (text: string) => {
    importMsg.replaceChildren();
    let snap: Snapshot;
    try {
      snap = await decodeBackup(text);
    } catch (e) {
      importMsg.replaceChildren(h('p', { class: 'app__err' }, (e as Error).message));
      return;
    }
    const discs = Object.keys(snap.collection.entries).filter((id) => known.has(id));
    const newDiscs = discs.filter((id) => !collection.has(id)).length;
    const notes = Object.keys(snap.ratings.items).length;
    const confirmBtn = h('button', { class: 'btn btn--primary', type: 'button' }, 'Juntar com o que tenho aqui');
    confirmBtn.addEventListener('click', () => {
      const addedDiscs = collection.merge(snap.collection);
      const changedNotes = ratings.merge(snap.ratings);
      track('backup_import', { added_albums: yesNo(addedDiscs > 0), added_ratings: yesNo(changedNotes > 0) });
      importMsg.replaceChildren(
        h('p', { class: 'app__ok' }, `Pronto! +${plural(addedDiscs, 'disco novo', 'discos novos')}, ${plural(changedNotes, 'nota atualizada', 'notas atualizadas')}.`),
        h('a', { class: 'btn', href: href.gallery() }, 'Ver minha galeria'),
      );
      paste.value = '';
      paintStats();
      onImported();
    });
    importMsg.replaceChildren(
      h(
        'div',
        { class: 'clip clip--note app__confirm' },
        h('p', {}, `Este backup tem ${plural(discs.length, 'disco', 'discos')} (${plural(newDiscs, 'novo', 'novos')} para este aparelho) e ${plural(notes, 'nota', 'notas')}.`),
        h('p', {}, 'Nada é apagado: os discos se somam e, se o mesmo disco tiver nota nos dois lugares, fica a mais recente.'),
        confirmBtn,
      ),
    );
  };

  file.addEventListener('change', () => {
    const f = file.files?.[0];
    if (f && f.size < 2_000_000) void f.text().then(preview);
    file.value = '';
  });

  // Arrived through a shared backup link: index.html moved the code from the URL fragment to
  // sessionStorage before analytics loaded (so it never shows up in page_location).
  let pending: string | null = null;
  try {
    pending = sessionStorage.getItem('disk-discovery:import');
    sessionStorage.removeItem('disk-discovery:import');
  } catch {
    /* storage blocked */
  }
  if (pending) {
    paste.value = pending;
    void preview(pending);
  }

  return h(
    'section',
    { class: 'view view--app' },
    h('h1', { class: 'headline' }, ransom('SEU APP')),
    h('div', { class: 'app__card clip' }, h('h2', { class: 'section-label' }, 'Instalar'), install),
    h(
      'div',
      { class: 'app__card clip' },
      h('h2', { class: 'section-label' }, 'Seus dados'),
      stats,
      h('p', {}, 'Sua coleção e suas notas ficam só neste aparelho e neste navegador, sem conta e sem servidor.'),
      persist,
    ),
    h(
      'div',
      { class: 'app__card clip' },
      h('h2', { class: 'section-label' }, 'Guardar um backup'),
      h('p', {}, 'Gera um código com tudo (discos e notas). Serve para trocar de navegador, passar do Safari para o app ou se precaver.'),
      h(
        'div',
        { class: 'app__actions' },
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => void doCopy() }, '📋 Copiar código'),
        h('button', { class: 'btn', type: 'button', onclick: () => void doShare() }, '🔗 Compartilhar link'),
        h('button', { class: 'btn', type: 'button', onclick: () => void doFile() }, '💾 Baixar arquivo'),
      ),
      codeBox,
      exportMsg,
      h('p', { class: 'app__fine' }, 'O link leva sua coleção e suas resenhas: envie só para você mesmo ou para quem quiser mostrar.'),
    ),
    h(
      'div',
      { class: 'app__card clip' },
      h('h2', { class: 'section-label' }, 'Restaurar um backup'),
      paste,
      h(
        'div',
        { class: 'app__actions' },
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => void preview(paste.value) }, 'Importar'),
        h('label', { class: 'btn app__filebtn' }, '📂 Abrir arquivo', file),
      ),
      importMsg,
    ),
  );
}
