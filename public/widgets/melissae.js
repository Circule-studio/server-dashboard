WIDGET_TYPES.melissae = {
  label: 'Melissae', icon: '/icons/melissae.svg', kind: 'melissae', refresh: 60_000, port: 443, scheme: 'https', placeholder: 'https://192.168.1.10',
  fields: ['url', 'username', 'password', 'insecureTls'], userRequired: true, urlHelp: 'melissae.urlHelp', passwordHelp: 'melissae.passwordHelp',
  sections: ['alerts', 'attackers', 'campaigns'],
  alerts: 'melissae.alertHelp',
};

RENDERERS.melissae = (d, w) => {
  const num = (n) => n.toLocaleString(LOCALE);
  const severityDot = { critical: 'bad', high: 'warn' };
  const verdictDot = { malicious: 'bad', suspicious: 'warn' };
  const link = (path, label) => h('a', { href: `${w.url.replace(/\/+$/, '')}${path}`, target: '_blank', rel: 'noopener', draggable: state.editing ? 'false' : null }, label);
  const row = (dot, title, label, right, sub) => h('li', {},
    h('div', { class: 'row' },
      h('span', { class: 'item-title', title }, dot == null ? null : h('span', { class: `dot ${dot}` }), dot == null ? null : ' ', label),
      h('span', { class: 'muted' }, right)),
    h('div', { class: 'item-sub' }, sub.filter(Boolean).join(' · ')));
  const block = (title, list, empty) => [
    h('div', { class: 'widget-subhead' }, title),
    list.length ? h('ul', { class: 'widget-list' }, list) : h('p', { class: 'muted' }, empty),
  ];
  const ago = (iso) => (iso ? fmtAgo(iso) : '');
  const online = d.sensors.filter((s) => s.state === 'ok' || s.state === 'degraded').length;
  const faulty = d.hidden ? [] : d.sensors.filter((s) => s.state !== 'ok');
  const anyDown = d.sensors.some((s) => s.state === 'down');

  return [
    h('div', { class: 'widget-stats' },
      h('div', {}, h('b', {}, num(d.events)), h('span', {}, t('melissae.events'))),
      h('div', {}, h('b', {}, num(d.attackers)), h('span', {}, t('melissae.attackers'))),
      h('div', { class: d.alerts.critical ? 'stat-bad' : d.alerts.open ? 'stat-warn' : '' }, h('b', {}, num(d.alerts.open)), h('span', {}, t('melissae.open'))),
      h('div', { class: anyDown ? 'stat-bad' : '' }, h('b', {}, `${online}/${d.sensors.length}`), h('span', {}, t('melissae.sensors')))),
    faulty.length ? h('ul', { class: 'widget-list melissae-sensors' }, faulty.map((s) => row(
      s.state === 'down' ? 'bad' : s.state === 'degraded' ? 'warn' : '', s.name, s.name, t(`melissae.state.${s.state}`),
      [s.state === 'down' && s.lastPush ? t('melissae.lastPush', { duration: fmtAgo(s.lastPush) }) : null]))) : null,
    d.protocols.length ? h('div', { class: 'crowdsec-chips melissae-protocols' }, d.protocols.map((p) => h('span', { class: 'badge' }, `${p.name.toUpperCase()} · ${num(p.count)}`))) : null,
    d.recentAlerts ? block(
      d.alerts.critical ? tp('melissae.toTriageCritical', d.alerts.critical, { n: num(d.alerts.critical) }) : t('melissae.toTriage'),
      d.recentAlerts.map((a) => row(severityDot[a.severity] || '', `${a.rule} (${t(`melissae.severity.${a.severity}`)})`, a.rule, ago(a.time),
        [t(`melissae.severity.${a.severity}`), a.ip, a.count > 1 ? `× ${num(a.count)}` : null])),
      t('melissae.noAlert')) : null,
    d.topAttackers ? block(t('melissae.topAttackers'),
      d.topAttackers.map((a) => row(verdictDot[a.verdict] || '', a.ip, [`${flag(a.country)} `.trimStart(), link(`/attackers/${encodeURIComponent(a.ip)}`, a.ip)], ago(a.time),
        [t(`melissae.verdict.${a.verdict}`), t('melissae.score', { score: a.score }), a.as])),
      t('melissae.noAttacker')) : null,
    d.campaigns ? block(d.campaigns.total ? `${t('melissae.campaigns')} · ${num(d.campaigns.total)}` : t('melissae.campaigns'),
      d.campaigns.list.map((c) => row(null, c.name, link(`/campaigns/${c.id}`, c.name), ago(c.time),
        [tp('melissae.members', c.size, { n: num(c.size) }), c.isNew ? t('melissae.newCampaign') : null])),
      t('melissae.noCampaign')) : null,
    d.hidden ? h('p', { class: 'muted widget-note' }, t('melissae.login')) : null,
  ].flat();
};
