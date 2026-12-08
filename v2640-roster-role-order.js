'use strict';

/*
 * v26.4.0 - Rose e popup Live ordinati per ruolo FIR.
 * Le maglie sono solo identificativi: non vengono usate per ordinare.
 * La patch non modifica i dati già salvati.
 */
(function () {
  const ROLE_ORDER = [
    'E', 'AD', 'CS', 'CD', 'AS', 'MA', 'MM',
    '3C', '3S', '3D', '2S', '2D', 'PD', 'T', 'PS', 'RI'
  ];

  const ROLE_INDEX = new Map(ROLE_ORDER.map((role, index) => [role, index]));

  function normalizeRole(value) {
    return String(value || '')
      .trim()
      .toLocaleUpperCase('it-IT')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
  }

  function roleCode(player) {
    const raw = normalizeRole(
      player?.currentRole ||
      player?.initialRole ||
      player?.role ||
      player?.ruolo ||
      ''
    );

    // Sigle usate nel modello FIR.
    if (ROLE_INDEX.has(raw)) return raw;

    // Compatibilità con alcune descrizioni testuali del ruolo.
    const aliases = {
      'ESTREMO': 'E',
      'ALA DESTRA': 'AD',
      'ALA SINISTRA': 'AS',
      'CENTRO SINISTRO': 'CS',
      'CENTRO DESTRO': 'CD',
      'MEDIANO DI APERTURA': 'MA',
      'MEDIANO DI MISCHIA': 'MM',
      'NUMERO 8': '8',
      'TERZA CENTRALE': '3C',
      'TERZA SINISTRA': '3S',
      'TERZA DESTRA': '3D',
      'SECONDA SINISTRA': '2S',
      'SECONDA DESTRA': '2D',
      'PILONE DESTRO': 'PD',
      'TALLONATORE': 'T',
      'PILONE SINISTRO': 'PS',
      'RISERVA': 'RI',
      'PANCHINA': 'RI'
    };

    return aliases[raw] || '';
  }

  function isReserve(player) {
    return roleCode(player) === 'RI' ||
      player?.status === 'BENCH' ||
      player?.status === 'OUT';
  }

  function orderedByRole(roster) {
    return (roster || [])
      .map((player, originalIndex) => ({ player, originalIndex }))
      .sort((a, b) => {
        const aReserve = isReserve(a.player);
        const bReserve = isReserve(b.player);

        // Le riserve vanno dopo i giocatori in formazione.
        if (aReserve !== bReserve) return aReserve ? 1 : -1;

        const aRole = roleCode(a.player);
        const bRole = roleCode(b.player);
        const aIndex = ROLE_INDEX.has(aRole) ? ROLE_INDEX.get(aRole) : 999;
        const bIndex = ROLE_INDEX.has(bRole) ? ROLE_INDEX.get(bRole) : 999;

        if (aIndex !== bIndex) return aIndex - bIndex;

        // Ruoli non riconosciuti e pari ruolo mantengono l'ordine d'origine.
        return a.originalIndex - b.originalIndex;
      })
      .map(entry => entry.player);
  }

  // Ordinamento del tabellino basato sul ruolo iniziale:
  // lo stato attuale del giocatore non sposta la sua posizione.
  function orderedForFormation(roster) {
    return (roster || [])
      .map((player, originalIndex) => {
        const startingRole =
          player?.initialRole ||
          player?.role ||
          player?.ruolo ||
          player?.currentRole ||
          '';

        const role = roleCode({
          ...player,
          currentRole: startingRole
        });

        return {
          player,
          originalIndex,
          role: role === '8' ? '3C' : role
        };
      })
      .sort((a, b) => {
        const aIndex = ROLE_INDEX.has(a.role) ? ROLE_INDEX.get(a.role) : 999;
        const bIndex = ROLE_INDEX.has(b.role) ? ROLE_INDEX.get(b.role) : 999;

        return aIndex - bIndex || a.originalIndex - b.originalIndex;
      })
      .map(entry => entry.player);
  }

  function titleCase(value) {
    return String(value || '')
      .trim()
      .toLocaleLowerCase('it-IT')
      .replace(/(^|[\s'-])(\p{L})/gu, (_, separator, letter) =>
        separator + letter.toLocaleUpperCase('it-IT')
      );
  }

  function normalizedSurname(value) {
    return String(value || '')
      .trim()
      .toLocaleLowerCase('it-IT')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  function playerName(player, roster) {
    if (!player) return 'NN';

    const name = titleCase(player.name);
    const surname = titleCase(player.surname);
    const sameSurname = (roster || []).filter(
      other => normalizedSurname(other?.surname) === normalizedSurname(player.surname)
    );

    if (sameSurname.length > 1) {
      return [name, surname].filter(Boolean).join(' ');
    }

    const initial = name ? name.charAt(0).toLocaleUpperCase('it-IT') : '';
    return `${initial ? `${initial}. ` : ''}${surname}`.trim();
  }

  // Nomi abbreviati usati da Live e dal tabellino.
  displayName = playerName;
  reportName = playerName;

  if (typeof v2631PlayerName === 'function') {
    v2631PlayerName = playerName;
  }

  // Sezione Rose.
  rosters = function () {
    const block = (title, roster) => {
      const players = orderedByRole(roster);

      return `<section class="card">
        <h2>${esc(title)} <span class="pill">${players.length}</span></h2>
        ${players.map(player => {
          const role = roleCode(player);
          const fullName = [titleCase(player.surname), titleCase(player.name)]
            .filter(Boolean)
            .join(' ');

          return `<div class="roster-row">
            <b>#${esc(player.number ?? '-')} ${esc(fullName)}</b>
            <small>${esc(player.birth || '')} · ${esc(role || 'Ruolo non indicato')} · ${player.status === 'FIELD' ? 'Titolare' : 'Panchina'}${player.flags?.length ? ' · ' + esc(player.flags.join('/')) : ''}</small>
          </div>`;
        }).join('') || '<p class="help">Nessun giocatore.</p>'}
      </section>`;
    };

    app.innerHTML =
      `<h1>Rose partita</h1>` +
      block(S.setup.home, S.homeRoster) +
      block(S.setup.away, S.awayRoster);
  };

  // Popup Live: mantiene ricerca, selezione, annullamento e "Senza giocatore".
  choosePlayer = function (side, title, filter, callback, allowNone = true) {
    const roster = rosterSide(side);
    const players = orderedByRole(roster.filter(filter));

    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal">
        <div class="modalbox">
          <h2>${title}</h2>
          <input id="searchPlayer" placeholder="Cerca numero o cognome">
          <div class="players">
            ${players.map(player => `
              <button data-player="${player.id}">
                <b>#${player.number ?? '-'} ${esc(playerName(player, roster))}</b>
                <small>${esc(player.status)}${roleCode(player) ? ' · ' + esc(roleCode(player)) : ''}${player.flags?.length ? ' · ' + esc(player.flags.join('/')) : ''}</small>
              </button>
            `).join('')}
          </div>
          ${allowNone ? '<button id="nonePlayer" class="outline full">Senza giocatore</button>' : ''}
          <button id="cancelPlayer" class="outline full">Annulla</button>
        </div>
      </div>
    `);

    const modal = document.querySelector('.modal');

    document.querySelector('#searchPlayer').oninput = event => {
      const query = event.target.value.toLocaleLowerCase('it-IT');

      document.querySelectorAll('[data-player]').forEach(button => {
        button.hidden = !button.textContent.toLocaleLowerCase('it-IT').includes(query);
      });
    };

    document.querySelectorAll('[data-player]').forEach(button => {
      button.onclick = () => {
        const player = roster.find(item => item.id === button.dataset.player);
        modal.remove();
        callback(player);
      };
    });

    if (allowNone) {
      document.querySelector('#nonePlayer').onclick = () => {
        modal.remove();
        callback(null);
      };
    }

    document.querySelector('#cancelPlayer').onclick = () => modal.remove();
  };

  // Formazioni salvate: stessa sequenza di ruoli per entrambe le squadre.
  lineupHtml = function (match) {
    const part = (title, roster) =>
      `<h3>${esc(title)}</h3>${orderedByRole(roster).map(player => {
        const role = roleCode(player);
        const flags = (player.flags || []).filter(flag => flag !== 'C' && flag !== 'V');
        const detail = [role, ...flags].filter(Boolean).join(' · ') || 'Ruolo non indicato';

        return `<div class="roster-row">
          <b>#${esc(player.number ?? '-')} ${esc(playerName(player, roster))}</b>
          <small>${esc(detail)}</small>
        </div>`;
      }).join('')}`;

    return part(match.setup.home, match.homePlayers) +
      part(match.setup.away, match.awayPlayers);
  };

  // Tabellino: titolari e panchina ordinati per ruolo iniziale.
  formationText = function (match, side) {
    const roster = side === 'home' ? match.homePlayers : match.awayPlayers;
    const orderedRoster = orderedForFormation(roster);
    const starters = orderedRoster.filter(
      player => player.intervals?.some(interval => interval.in === 0)
    );
    const used = new Set(starters.map(player => player.id));
    const parts = [];

    for (const player of starters) {
      const changes = match.events
        .filter(event =>
          ['Cambio', 'Cambio temporaneo'].includes(event.type) &&
          event.side === side &&
          event.outId === player.id
        )
        .slice()
        .reverse();

      changes.forEach(event => used.add(event.inId));

      const substitutions = changes.length
        ? ' (' + changes.map(event => {
            const substitute = roster.find(item => item.id === event.inId);
            return `${event.time.label} ${playerName(substitute, roster)}`;
          }).join(', ') + ')'
        : '';

      parts.push(playerName(player, roster) + substitutions);
    }

    const reserves = orderedRoster.filter(player => !used.has(player.id));

    if (reserves.length) {
      parts.push('Panchina: ' + reserves.map(player =>
        `${playerName(player, roster)}${player.flags?.includes('1L') ? ' (1L)' : ''}`
      ).join(', '));
    }

    return parts.join('; ');
  };

  if (typeof v2631Roster === 'function') {
    v2631Roster = formationText;
  }

  // Corregge maiuscole/minuscole anche nei nomi già registrati nelle note.
  const previousNotes = notes;

  if (typeof previousNotes === 'function') {
    notes = function (match) {
      let text = previousNotes(match);
      const allPlayers = [...(match.homePlayers || []), ...(match.awayPlayers || [])];

      for (const player of allPlayers) {
        const formatted = playerName(player, allPlayers);
        const variants = [
          player.name && player.surname ? `${player.name.charAt(0)}. ${player.surname}` : '',
          player.name && player.surname ? `${player.name} ${player.surname}` : '',
          player.surname || ''
        ].filter(Boolean);

        for (const variant of variants) {
          const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          text = text.replace(new RegExp(escaped, 'gi'), formatted);
        }
      }

      return text;
    };
  }

  window.V2640_ROLE_ORDER = {
    order: orderedByRole,
    roleCode,
    name: playerName
  };
})();