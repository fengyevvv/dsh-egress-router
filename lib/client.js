// Browser companion for dsh-egress-router. The Host settings form (backed by
// the profile's cordis.patch.yml) is the single source of truth: the UI writes
// it, the Host watches the entry and re-routes immediately.
window.__ModuleLoader__.load({
	id: 'dsh-egress-router',
	factory: (require) => {
		const module = { exports: {} };
		const React = require('react');
		const h = React.createElement;
		const NS = 'egress-router';

		const COPY = {
			zh: {
				title: '出站分流',
				description: '设置常规请求的出口。DeepSeek API 可单独选择线路，切换只影响新请求。',
				direct: '全部直连',
				system: '跟随系统',
				manual: '手动代理',
				proxy: '代理地址',
				placeholder: 'http://127.0.0.1:8080',
				modelTitle: 'DeepSeek 模型连接', modelDirect: '直连', modelProxy: '代理', auto: '自动切换',
				apiDirect: 'API 直连', apiProxy: 'API 代理', current: '当前线路', pending: '等待检测', unknown: '未检测',
				test: '立即检测', checking: '检测中…', more: '高级设置', save: '保存设置', error: '无法读取线路状态',
				modelProxyInput: '独立代理地址（留空使用常规代理）', modelOff: '全部直连已启用，模型固定直连。',
				disabled: '分流未启用', noProxy: '未设置代理', proxyFail: '代理未连接', general: '常规代理', dedicated: '独立代理', active: '已配置',
				network: '连接失败', reset: '连接重置', timeout: '超时', cooldown: '回切等待（秒）',
				interval: '检测间隔（秒）', limit: '检测超时（秒）', last: '上次检测', refused: '代理未启动',
				detail: '直连连续失败 2 次且代理可用时切换。直连连续恢复 3 次并经过等待期后切回。',
				notice: '匿名探测只验证 HTTPS 连接。401 表示接口可达。',
				bothFail: '两条线路均不可用，请检查网络和代理设置。', emergencyActive: '应急名单已生效',
				proxyHint: '支持 HTTP 和 HTTPS 代理，本机回环地址始终直连。',
				emergencyTitle: '应急直连',
				emergencyBadge: '仅代理不可用时生效',
				emergencyHint: '常规代理故障时允许下列网站直连，其他网站维持原有分流。模型线路由上方单独控制。',
				emergencyPlaceholder: '输入域名或 IP，例如 example.org',
				add: '添加',
				remove: '删除',
				emergencyEmpty: '尚未添加。',
				emergencyInvalid: '请输入域名或 IP（不要带 http:// 或路径）',
				emergencyNote: '支持域名与具体 IP。请逐项填写，网段和通配符无效。',
				invalid: '请输入有效的 http(s) 代理地址',
				failed: '保存失败，请重试',
				readOnly: '当前设置只读',
				saved: '已保存'
			},
			en: {
				title: 'Egress routing',
				description: 'Choose the default route. The DeepSeek API can use a separate route for new requests.',
				direct: 'Direct only',
				system: 'Follow system',
				manual: 'Manual proxy',
				proxy: 'Proxy URL',
				placeholder: 'http://127.0.0.1:8080',
				modelTitle: 'DeepSeek model', modelDirect: 'Direct', modelProxy: 'Proxy', auto: 'Automatic',
				apiDirect: 'API direct', apiProxy: 'API proxy', current: 'Active route', pending: 'Pending', unknown: 'Untested',
				test: 'Check now', checking: 'Checking…', more: 'Advanced settings', save: 'Save settings', error: 'Route status unavailable',
				modelProxyInput: 'Dedicated proxy URL (blank uses the default)', modelOff: 'Direct-only mode also applies to the model.',
				disabled: 'Routing disabled', noProxy: 'No proxy', proxyFail: 'Proxy unavailable', general: 'Default proxy', dedicated: 'Dedicated proxy', active: 'Configured',
				network: 'Network error', reset: 'Connection reset', timeout: 'Timeout', cooldown: 'Return delay (s)',
				interval: 'Interval (s)', limit: 'Timeout (s)', last: 'Last check', refused: 'Proxy offline',
				detail: 'Switch after two direct failures when the proxy is healthy. Return after three good checks and the cooldown.',
				notice: 'Anonymous HTTPS check. HTTP 401 means reachable.',
				bothFail: 'Both routes are down. Check the network and proxy settings.', emergencyActive: 'Emergency list active',
				proxyHint: 'HTTP and HTTPS proxies are supported. Loopback always stays direct.',
				emergencyTitle: 'Emergency direct',
				emergencyBadge: 'Only while the proxy is unavailable',
				emergencyHint:
					'These sites can connect directly when the default proxy fails. The model uses its own policy.',
				emergencyPlaceholder: 'Hostname or IP, e.g. example.org',
				add: 'Add',
				remove: 'Remove',
				emergencyEmpty: 'No hosts yet.',
				emergencyInvalid: 'Enter a hostname or IP (no http:// or path)',
				emergencyNote: 'Use hostnames or exact IP addresses. Wildcards and ranges are unsupported.',
				invalid: 'Enter a valid http(s) proxy URL',
				failed: 'Save failed, please retry',
				readOnly: 'Settings are read-only',
				saved: 'Saved'
			}
		};

		const CSS = `
			.dshEgressRow{border-bottom:.5px solid var(--dsw-alias-border-l2);padding:16px 0;display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font-size:13px}
			.dshEgressHead{display:flex;align-items:center;gap:8px}
			.dshEgressText{display:flex;flex:1;min-width:0;flex-direction:column;gap:4px;padding-right:48px}
			.dshEgressTitle{font-size:14px;font-weight:400;line-height:22px}
			.dshEgressHint{color:var(--dsw-alias-label-tertiary);font-size:12px;font-weight:400;line-height:18px}
			.dshEgressSelect{height:36px;padding:0 12px;border:0;border-radius:18px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:22px;cursor:pointer}
			.dshEgressSelect:disabled{opacity:.6;cursor:default}
			.dshEgressForm{display:flex;flex-direction:column;gap:10px}
			.dshEgressField{display:flex;flex-direction:column;gap:5px}
			.dshEgressField input{box-sizing:border-box;width:100%;padding:8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-input);color:var(--dsw-alias-label-primary);font:inherit}
			.dshEgressCheck{display:inline-flex;align-items:center;gap:6px;cursor:pointer;color:var(--dsw-alias-label-primary)}
			.dshEgressStatus{min-height:16px}
			.dshEgressError{color:var(--dsw-alias-label-error);font-size:12px}
			.dshEgressSaved{color:var(--dsw-alias-label-tertiary);font-size:12px}
			.dshEgressSection{display:flex;flex-direction:column;gap:8px;border-top:.5px solid var(--dsw-alias-border-l2);padding-top:12px}
			.dshEgressSectionHead{display:flex;align-items:center;gap:8px}
			.dshEgressSectionTitle{font-size:13px;font-weight:500;line-height:20px}
			.dshEgressBadge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:18px}
			.dshEgressAddRow{display:flex;gap:8px}
			.dshEgressAddRow input{box-sizing:border-box;flex:1;min-width:0;padding:8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-input);color:var(--dsw-alias-label-primary);font:inherit}
			.dshEgressAddBtn{flex:none;height:36px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer}
			.dshEgressAddBtn:disabled{opacity:.5;cursor:default}
			.dshEgressList{display:flex;flex-direction:column;gap:6px}
			.dshEgressItem{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-input);font-size:13px}
			.dshEgressRemove{flex:none;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:16px;line-height:22px;cursor:pointer}
			.dshEgressRemove:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
			.dshEgressRemove:disabled{opacity:.5;cursor:default}
			.dshEgressLive{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:1px}
			.dshEgressChoices{display:flex;flex:none;gap:2px;padding:3px;border-radius:18px;background:var(--dsw-alias-bg-module-platform)}
			.dshEgressChoices button{border:none;background:transparent;color:inherit;cursor:pointer;font:inherit;line-height:22px;border-radius:15px;padding:3px 12px}
			.dshEgressChoices button[aria-pressed=true]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-module-platform)}
			.dshEgressChoices button:disabled{cursor:default;opacity:.6}
			.dshEgressPanel{border:1px solid var(--dsw-alias-border-l2);padding:10px 13px;border-radius:12px;display:grid;gap:9px}
			.dshEgressLine{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:13px;min-height:20px}
			.dshEgressMeasure{display:flex;align-items:center;gap:7px;font-variant-numeric:tabular-nums}
			.dshEgressDot{width:7px;height:7px;border-radius:100%;background:currentColor;opacity:.6}
			.dshEgressDot[data-state=up]{opacity:1;background:#20ac81}
			.dshEgressDot[data-state=down]{opacity:1;background:#e48256}
			.dshEgressLive button{height:31px;font-size:12px;padding:0 11px}
			.dshEgressLive small{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:12px;font-variant-numeric:tabular-nums}
			.dshEgressSection details summary{cursor:pointer;line-height:24px;font-size:12px;color:var(--dsw-alias-label-tertiary)}
			.dshEgressNumbers{display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:8px}
			.dshEgressSection form{margin:6px 0}
			.dshEgressSection header{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center}
			.dshEgressRow :focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:2px}
		`;

		function ensureStyles() {
			if (document.querySelector('style[data-plugin-css="dsh-egress-router"]')) return;
			const tag = document.createElement('style');
			tag.dataset.plugin = 'dsh-egress-router';
			tag.dataset.pluginCss = 'dsh-egress-router';
			tag.textContent = CSS;
			document.head.appendChild(tag);
		}

		function modelModeOf(value) {
			return value?.modelMode ?? (value?.keepModelDirect === false ? 'proxy' : 'direct');
		}

		function modeOf(value) {
			return ['direct', 'system', 'manual'].includes(value?.mode) ? value.mode : 'system';
		}

		function proxyValid(value) {
			try {
				const url = new URL(String(value ?? '').trim());
				return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
			} catch {
				return false;
			}
		}

		function normalizeHost(value) {
			let host = String(value ?? '').trim();
			if (!host) return '';
			host = host.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
			host = host.replace(/^\[|\]$/g, '');
			if (!host || /[\s,;*@?#]/.test(host)) return '';
			if (host.includes(':')) {
				try { new URL('http://[' + host + ']/'); } catch { return ''; }
			} else if (!/^[a-z\d](?:[a-z\d.-]*[a-z\d])?$/i.test(host) || host.includes('..')) return '';
			return host;
		}

		function Model({ t, generalMode, selected, value, save, disabled }) {
			const [live, setLive] = React.useState({});
			const [busy, setBusy] = React.useState(false);
			const [fault, setFault] = React.useState(false);
			const [invalid, setInvalid] = React.useState(false);
			const generation = React.useRef(0);
			const task = React.useRef(null);
			const read = React.useCallback(async (manual) => {
				if (task.current) {
					if (!manual) return;
					task.current.abort();
				}
				const id = ++generation.current;
				const ctrl = new AbortController();
				task.current = ctrl;
				const timeout = setTimeout(() => ctrl.abort(), 18500);
				if (manual) setBusy(true);
				try {
					const res = await fetch('api/egress-router.status', {
						method: manual ? 'POST' : 'GET', signal: ctrl.signal, cache: 'no-store'
					});
					if (!res.ok) throw new Error('status');
					const data = await res.json();
					if (id === generation.current) { setLive(data); setFault(false); }
				} catch {
					if (id === generation.current) setFault(true);
				} finally {
					clearTimeout(timeout);
					if (id === generation.current) { task.current = null; setBusy(false); }
				}
			}, []);
			React.useEffect(() => {
				void read(false);
				const timer = setInterval(() => { if (!document.hidden) void read(false); }, 2200);
				return () => {
					clearInterval(timer); generation.current++; task.current?.abort(); task.current = null;
				};
			}, [read, selected, generalMode]);
			const locked = generalMode === 'direct';
			const mode = locked ? 'direct' : selected;
			const labels = { direct: t('modelDirect'), proxy: t('modelProxy'), auto: t('auto'),
				error: t('error'), pending: t('pending'), disabled: t('disabled') };
			function check(label, r) {
				const codes = { ECONNRESET: 'reset', ECONNREFUSED: 'refused', TIMEOUT: 'timeout', NO_PROXY: 'noProxy' };
				const text = !r ? t('pending') : r.ok ? r.ms + ' ms' :
					r.status ? 'HTTP ' + r.status : codes[r.error] ? t(codes[r.error]) : r.error || t('network');
				return h('div', { className:'dshEgressLine' }, h('span', null, label),
					h('span', { className:'dshEgressMeasure', title: r?.status ? 'HTTP ' + r.status : r?.error },
						h('i', { className:'dshEgressDot', 'data-state': !r ? 'idle' : r.ok ? 'up' : 'down' }), text));
			}
			const number = (key, label, def, min, max) => h('label', { className:'dshEgressField' },
				t(label), h('input', {type:'number', name:key, min, max, step:1, required:true, disabled,
					defaultValue: (value[key] ?? def) / 1000 }));
			const submit = (e) => {
				e.preventDefault();
				const form = new FormData(e.currentTarget);
				const modelProxy = String(form.get('modelProxy') ?? '').trim();
				if (modelProxy && !proxyValid(modelProxy)) { setInvalid(true); return; }
				setInvalid(false);
				void save({ modelProxy, modelIntervalMs:Number(form.get('modelIntervalMs')) * 1000,
					modelTimeoutMs:Number(form.get('modelTimeoutMs')) * 1000, cooldownMs:Number(form.get('cooldownMs')) * 1000 });
			};
			const bothDown = mode === 'auto' && live.direct?.networkError && live.via?.networkError;
			return h('div', { className:'dshEgressSection' },
				h('header', null, h('div', { className:'dshEgressTitle' }, t('modelTitle')),
					h('div', { className:'dshEgressChoices', role:'group', 'aria-label':t('modelTitle') },
						['direct','proxy','auto'].map(k => h('button', { type:'button', key:k, disabled:disabled || locked,
							'aria-pressed':mode === k, onClick:() => { if (mode !== k) void save({modelMode:k}); }
						},labels[k])))),
				h('div', { className:'dshEgressHint' }, locked ? t('modelOff') : mode === 'auto' ? t('detail') : t('notice')),
				h('div', { className:'dshEgressPanel' },
					h('div', { className:'dshEgressLine' }, h('span',null,t('current')),
						h('b', {style:{fontWeight:500}}, fault ? t('error') : labels[live.route] || t('pending'))),
					mode !== 'proxy' && check(t('apiDirect'),live.direct),
					mode !== 'direct' && check(t('apiProxy'),live.via),
					!locked && h('div', {className:'dshEgressHint'}, t('general')+'  '+(live.hasGeneralProxy ? t('active') : t('noProxy')),
						mode !== 'direct' && '   ·   '+t('apiProxy')+'  '+t(live.proxySource === 'dedicated' ? 'dedicated' : live.proxySource === 'general' ? 'general' : 'noProxy')),
					h('div',{className:'dshEgressLive'},
						h('button',{className:'dshEgressAddBtn',type:'button',disabled:disabled || busy || live.checking,
							onClick:()=>void read(true)},t(busy || live.checking ? 'checking' : 'test')),
						live.emergency && h('span',{className:'dshEgressBadge'},t('emergencyActive')),
						live.checked > 0 && h('small',null,t('last')+'  '+new Date(live.checked).toLocaleTimeString([], {hour12:false})))),
				bothDown && h('div',{className:'dshEgressError',role:'alert'},t('bothFail')),
				!locked && h('details',null,h('summary',null,t('more')),
					h('form',{className:'dshEgressForm',onSubmit:submit,key:[value.modelProxy,value.modelTimeoutMs,value.modelIntervalMs,value.cooldownMs].join('|')},
						h('label',{className:'dshEgressField'},t('modelProxyInput'),
							h('input',{type:'text',name:'modelProxy',defaultValue:value.modelProxy ?? '',placeholder:t('placeholder'),disabled,spellCheck:false})),
						h('div',{className:'dshEgressNumbers'},number('modelIntervalMs','interval',30000,10,300),
							number('modelTimeoutMs','limit',5000,1,15),number('cooldownMs','cooldown',120000,10,600)),
						h('div',{className:'dshEgressHint'},t('notice')),
						invalid && h('span',{className:'dshEgressError'},t('invalid')),
						h('button',{type:'submit',className:'dshEgressAddBtn',disabled},t('save')))));
		}

		function Row({ scope, t }) {
			const snapshot = React.useSyncExternalStore(
				React.useCallback((listener) => scope.subscribe(listener), [scope]),
				React.useCallback(() => scope.getSnapshot(), [scope]),
				React.useCallback(() => scope.getSnapshot(), [scope])
			);
			const [draft, setDraft] = React.useState({
				mode: 'system',
				proxy: '',
				modelMode: 'direct',
				emergencyDirectHosts: []
			});
			const [hostInput, setHostInput] = React.useState('');
			const [hostError, setHostError] = React.useState('');
			const [dirty, setDirty] = React.useState(false);
			const [saving, setSaving] = React.useState(false);
			const [error, setError] = React.useState('');
			const [saved, setSaved] = React.useState(false);
			const alive = React.useRef(true);

			React.useEffect(() => {
				alive.current = true;
				return () => {
					alive.current = false;
				};
			}, []);

			React.useEffect(() => {
				if (dirty || snapshot.status !== 'ready') return;
				const value = snapshot.value ?? {};
				const next = {
					mode: modeOf(value),
					proxy: String(value.proxy ?? ''),
					modelMode: modelModeOf(value),
					emergencyDirectHosts: Array.isArray(value.emergencyDirectHosts) ? value.emergencyDirectHosts.map(String) : []
				};
				setDraft((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
			}, [snapshot, dirty]);

			if (snapshot.status !== 'ready') return null;

			const disabled = snapshot.writable === false || saving;

			const persist = async (fields, expectedRevision) => {
				setSaving(true);
				setError('');
				setSaved(false);
				try {
					await scope.mutate(
						Object.entries(fields).map(([key, value]) => ({ op: 'set', path: [key], value })),
						expectedRevision
					);
					if (!alive.current) return;
					const current = scope.getSnapshot();
					setDraft({
						mode: modeOf(current.value ?? {}),
						proxy: String(current.value?.proxy ?? ''),
						modelMode: modelModeOf(current.value),
						emergencyDirectHosts: Array.isArray(current.value?.emergencyDirectHosts)
							? current.value.emergencyDirectHosts.map(String)
							: []
					});
					setDirty(false);
					setSaved(true);
				} catch {
					if (alive.current) {
						setError(t('failed'));
						const current = scope.getSnapshot()?.value ?? {};
						setDraft({ mode: modeOf(current), proxy: String(current.proxy ?? ''), modelMode:modelModeOf(current),
							emergencyDirectHosts:current.emergencyDirectHosts || [] });
						setDirty(false);
					}
				} finally {
					if (alive.current) setSaving(false);
				}
			};

			const changeMode = (mode) => {
				if (mode === draft.mode || saving) return;
				setDraft((before) => ({ ...before, mode }));
				setDirty(false);
				setError('');
				if (mode === 'manual' && !proxyValid(draft.proxy)) {
					setDirty(true);
					return;
				}
				void persist({ mode }, snapshot.revision);
			};

			const commitProxy = () => {
				if (saving || draft.mode !== 'manual' || !proxyValid(draft.proxy)) return;
				if (!dirty) return;
				void persist({ proxy: draft.proxy.trim(), mode: 'manual' }, snapshot.revision);
			};

			const addHost = () => {
				if (saving || disabled) return;
				const host = normalizeHost(hostInput);
				if (!host) {
					setHostError(t('emergencyInvalid'));
					return;
				}
				const list = draft.emergencyDirectHosts ?? [];
				if (list.some((item) => item.toLowerCase() === host.toLowerCase())) {
					setHostInput('');
					setHostError('');
					return;
				}
				setHostError('');
				setHostInput('');
				void persist({ emergencyDirectHosts: [...list, host] }, snapshot.revision);
			};

			const removeHost = (host) => {
				if (saving || disabled) return;
				const list = (draft.emergencyDirectHosts ?? []).filter((item) => item !== host);
				void persist({ emergencyDirectHosts: list }, snapshot.revision);
			};

			const invalid = draft.mode === 'manual' && dirty && !proxyValid(draft.proxy);

			return h(
				'div',
				{ className: 'dshEgressRow' },
				h(
					'div',
					{ className: 'dshEgressHead' },
					h(
						'div',
						{ className: 'dshEgressText' },
						h('div', { className: 'dshEgressTitle' }, t('title')),
						h('div', { className: 'dshEgressHint' }, t('description'))
					),
					h(
						'select',
						{
							className: 'dshEgressSelect',
							'aria-label': t('title'),
							value: draft.mode,
							disabled,
							onChange: (event) => changeMode(event.target.value)
						},
						h('option', { value: 'direct' }, t('direct')),
						h('option', { value: 'system' }, t('system')),
						h('option', { value: 'manual' }, t('manual'))
					)
				),
				draft.mode === 'manual' &&
					h(
						'div',
						{ className: 'dshEgressForm' },
						h(
							'label',
							{ className: 'dshEgressField' },
							t('proxy'),
							h('input', {
								type: 'text',
								value: draft.proxy,
								placeholder: t('placeholder'),
								spellCheck: false,
								disabled,
								onChange: (event) => {
									const proxy = event.target.value;
									setDraft((before) => ({ ...before, proxy }));
									setDirty(true);
									setSaved(false);
									setError('');
								},
								onBlur: commitProxy,
								onKeyDown: (event) => {
									if (event.key === 'Enter') {
										event.preventDefault();
										event.currentTarget.blur();
									}
								}
							})
						),
						h('div', { className: 'dshEgressHint' }, t('proxyHint'))
					),
				h(Model,{ t, generalMode:draft.mode, selected:draft.modelMode, value:snapshot.value ?? {},
					save:fields => persist(fields, snapshot.revision), disabled:disabled || dirty }),
				h(
					'div',
					{ className: 'dshEgressSection' },
					h(
						'div',
						{ className: 'dshEgressSectionHead' },
						h('div', { className: 'dshEgressSectionTitle' }, t('emergencyTitle')),
						h('span', { className: 'dshEgressBadge' }, t('emergencyBadge'))
					),
					h('div', { className: 'dshEgressHint' }, t('emergencyHint')),
					h(
						'div',
						{ className: 'dshEgressAddRow' },
						h('input', {
							type: 'text',
							value: hostInput,
							placeholder: t('emergencyPlaceholder'),
							spellCheck: false,
							disabled,
							onChange: (event) => {
								setHostInput(event.target.value);
								setHostError('');
							},
							onKeyDown: (event) => {
								if (event.key === 'Enter') {
									event.preventDefault();
									addHost();
								}
							}
						}),
						h(
							'button',
							{
								type: 'button',
								className: 'dshEgressAddBtn',
								disabled: disabled || !hostInput.trim(),
								onClick: addHost
							},
							t('add')
						)
					),
					hostError && h('div', { className: 'dshEgressError', role: 'alert' }, hostError),
					(draft.emergencyDirectHosts?.length ?? 0) > 0
						? h(
								'div',
								{ className: 'dshEgressList' },
								draft.emergencyDirectHosts.map((host) =>
									h(
										'div',
										{ className: 'dshEgressItem', key: host },
										h('span', null, host),
										h(
											'button',
											{
												type: 'button',
												className: 'dshEgressRemove',
												'aria-label': `${t('remove')} ${host}`,
												disabled,
												onClick: () => removeHost(host)
											},
											'×'
										)
									)
								)
							)
						: h('div', { className: 'dshEgressHint' }, t('emergencyEmpty')),
					h('div', { className: 'dshEgressHint' }, t('emergencyNote'))
				),
				h(
					'div',
					{ className: 'dshEgressStatus', 'aria-live': 'polite' },
					snapshot.writable === false && h('span', { className: 'dshEgressHint' }, t('readOnly')),
					invalid && h('span', { className: 'dshEgressError', role: 'alert' }, t('invalid')),
					error && h('span', { className: 'dshEgressError', role: 'alert' }, error),
					!invalid && !error && saved && h('span', { className: 'dshEgressSaved' }, t('saved'))
				)
			);
		}

		const inject = ['slots', 'locale', 'configForms'];

		function apply(ctx) {
			ensureStyles();
			ctx.effect(() => ctx.locale.register('settings.egress', COPY), 'dsh-egress-router: translations');
			const t = ctx.locale.bind('settings.egress');
			let scope;
			try {
				scope = ctx.configForms.get(NS);
			} catch {
				return;
			}
			if (!scope) return;
			ctx.slots.inject('settings.general.item', () =>
				ctx.slots.register(
					{
						name: 'settings.general.item',
						id: NS,
						order: 25,
						locale: 'settings.egress',
						inject: () => ({ scope, t })
					},
					Row
				)
			);
		}

		module.exports = { apply, inject };
		return module.exports;
	}
});
