WIDGET_TYPES.melissae = {
  label: 'Melissae', icon: '/icons/melissae.svg', kind: 'melissae', refresh: 60_000, port: 443, scheme: 'https', placeholder: 'https://192.168.1.10',
  fields: ['url', 'apiKey', 'insecureTls'], urlHelp: 'melissae.urlHelp', keyLabel: 'melissae.token', keyHelp: 'melissae.tokenHelp',
  sections: ['attackers', 'campaigns'],
  alerts: 'melissae.alertHelp',
};

RENDERERS.melissae = (d, w) => {
  const num = (n) => n.toLocaleString(LOCALE);
  const verdictDot = { malicious: 'bad', suspicious: 'warn' };
  const link = (path, label) => h('a', { href: `${w.url.replace(/\/+$/, '')}${path}`, target: '_blank', rel: 'noopener', draggable: state.editing ? 'false' : null }, label);
  const row = (dot, title, label, right, sub) => h('li', {},
    h('div', { class: 'row' },
      h('span', { class: 'item-title', title }, dot == null ? null : h('span', { class: `dot ${dot}` }), dot == null ? null : ' ', label),
      h('span', { class: 'muted' }, right)),
    h('div', { class: 'item-sub', title: sub.filter(Boolean).join(' · ') }, sub.filter(Boolean).join(' · ')));
  const block = (title, list, empty) => [
    h('div', { class: 'widget-subhead' }, title),
    list.length ? h('ul', { class: 'widget-list' }, list) : h('p', { class: 'muted' }, empty),
  ];
  const ago = (iso) => (iso ? fmtAgo(iso) : '');
  const stat = (value, label) => h('div', {}, h('b', {}, num(value)), h('span', {}, t(label)));

  return [
    h('div', { class: 'widget-stats' },
      stat(d.attackers, 'melissae.attackers'),
      stat(d.verdicts.malicious, 'melissae.malicious'),
      stat(d.verdicts.suspicious, 'melissae.suspicious'),
      stat(d.activeCampaigns, 'melissae.sec.campaigns')),
    d.topAttackers ? block(t('melissae.topAttackers'),
      d.topAttackers.map((a) => row(verdictDot[a.verdict] || '', a.ip, [`${flag(a.country)} `.trimStart(), link(`/attackers/${encodeURIComponent(a.ip)}`, a.ip)], ago(a.time),
        [t(`melissae.verdict.${a.verdict}`), t('melissae.score', { score: a.score }), a.protocols.join(', ').toUpperCase(), a.as])),
      t('melissae.noAttacker')) : null,
    d.campaigns ? block(t('melissae.campaigns'),
      d.campaigns.list.map((c) => row(null, c.name, link(`/campaigns/${c.id}`, c.name), ago(c.time),
        [tp('melissae.members', c.size, { n: num(c.size) }), c.confidence ? t(`melissae.confidence.${c.confidence}`) : null, c.isNew ? t('melissae.newCampaign') : null])),
      t('melissae.noCampaign')) : null,
    d.hidden ? h('p', { class: 'muted widget-note' }, t('melissae.login')) : null,
  ].flat();
};
