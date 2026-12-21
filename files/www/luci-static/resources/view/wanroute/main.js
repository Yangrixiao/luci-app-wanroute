'use strict';
'require view';
'require form';
'require uci';
'require rpc';
'require ui';

var callStatus = rpc.declare({
	object: 'luci.wanroute',
	method: 'status'
});

var callSync = rpc.declare({
	object: 'luci.wanroute',
	method: 'sync'
});

function renderBadge(text, bg, fg) {
	return E('span', {
		style: 'display:inline-block;padding:2px 8px;border-radius:10px;font-size:12px;font-weight:600;margin-right:6px;background:' + bg + ';color:' + (fg || '#fff') + ';'
	}, text);
}

function buildStatusMap(statusData) {
	var map = {};
	var rules = (statusData && Array.isArray(statusData.rules)) ? statusData.rules : [];
	for (var i = 0; i < rules.length; i++) {
		map[rules[i].section] = rules[i];
	}
	return map;
}

function renderStatusHeader(statusData, onSync) {
	var ifaces = (statusData && Array.isArray(statusData.interfaces)) ? statusData.interfaces : [];
	var ifaceNodes = ifaces.map(function(it) {
		var label = it.name + (it.up ? (' (' + (it.ipv4 || it.device || '在线') + ')') : ' (离线)');
		return renderBadge(label, it.up ? '#2e7d32' : '#9e9e9e');
	});

	if (ifaceNodes.length === 0) {
		ifaceNodes.push(renderBadge('未检测到 WAN 接口', '#9e9e9e'));
	}

	var countText = 'IPv4 路由: ' + (statusData.route_count_v4 || 0) + ' 条  |  IPv6 路由: ' + (statusData.route_count_v6 || 0) + ' 条';
	var updatedText = '上次同步: ' + (statusData.updated_at || '尚未同步');

	var syncBtn = E('button', {
		'class': 'btn cbi-button cbi-button-action',
		'click': ui.createHandlerFn(this, onSync)
	}, '立即同步路由');

	return E('div', {
		'id': 'wanroute-status-panel',
		'class': 'cbi-section',
		'style': 'padding:12px 16px;margin-bottom:14px;'
	}, [
		E('div', {
			'style': 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;'
		}, [
			E('div', {}, [
				E('div', { 'style': 'margin-bottom:6px;' }, ifaceNodes),
				E('div', { 'style': 'font-size:13px;opacity:0.85;' }, countText + '    ·    ' + updatedText)
			]),
			E('div', {}, [ syncBtn ])
		])
	]);
}

function formatRuleRuntime(st) {
	if (!st) {
		return E('span', { 'style': 'color:#888;' }, '待同步');
	}
	if (st.status === 'disabled') {
		return renderBadge('已禁用', '#9e9e9e');
	}
	if (st.status === 'iface_down') {
		return renderBadge('出口离线 (已回落默认)', '#ed6c02');
	}
	if (st.status === 'unresolved') {
		return renderBadge('解析失败', '#d32f2f');
	}
	if (st.status === 'invalid') {
		return renderBadge('配置不完整', '#d32f2f');
	}

	var ips = [];
	if (st.resolved_v4) ips.push(st.resolved_v4);
	if (st.resolved_v6) ips.push(st.resolved_v6);
	var devText = st.actual_dev ? (' → ' + st.actual_dev) : '';

	return E('div', {}, [
		renderBadge('已生效' + devText, '#2e7d32'),
		E('div', { 'style': 'font-size:12px;opacity:0.8;margin-top:3px;word-break:break-all;' }, ips.join(' | ') || '-')
	]);
}

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('wanroute'),
			callStatus().catch(function() {
				return { updated_at: '', enabled: false, route_count_v4: 0, route_count_v6: 0, interfaces: [], rules: [] };
			})
		]);
	},

	render: function(data) {
		var statusData = data[1] || {};
		var statusMap = buildStatusMap(statusData);
		var ifaces = (statusData && Array.isArray(statusData.interfaces)) ? statusData.interfaces : [];

		var m = new form.Map('wanroute', 'WAN 域名 / IP 路由分流',
			'按域名、IP 或 CIDR 指定流量走特定 WAN 出口（纯内核路由，与 eBPF / 透明代理零冲突；指定出口离线时自动回落默认 WAN）。');

		var s, o;

		// 全局设置
		s = m.section(form.NamedSection, 'main', 'global', '全局设置');
		s.addremove = false;
		s.anonymous = false;

		o = s.option(form.Flag, 'enabled', '启用 WAN 路由分流');
		o.rmempty = false;
		o.default = '1';

		o = s.option(form.Value, 'dns_server', '域名解析 DNS',
			'用于解析规则中的域名，默认 223.5.5.5（留空则使用路由器默认 DNS）。');
		o.placeholder = '223.5.5.5';
		o.default = '223.5.5.5';

		o = s.option(form.Value, 'sync_interval', '定时同步间隔（分钟）',
			'用于追踪 DDNS 域名 IP 变化；设为 0 则关闭定时同步（仍会在 PPPoE 重拨时自动同步）。');
		o.datatype = 'range(0,59)';
		o.default = '5';
		o.placeholder = '5';

		// 分流规则列表
		s = m.section(form.GridSection, 'rule', '分流规则（支持域名 + IP / CIDR）');
		s.addremove = true;
		s.anonymous = true;
		s.sortable = true;
		s.nodescriptions = true;

		o = s.option(form.Flag, 'enabled', '启用');
		o.rmempty = false;
		o.default = '1';
		o.editable = true;

		o = s.option(form.Value, 'name', '备注');
		o.placeholder = '如: node-a / site-b';
		o.rmempty = true;

		o = s.option(form.Value, 'target', '目标（域名 / IP / CIDR）');
		o.placeholder = '如: example.com 或 1.2.3.4/32（支持逗号分隔多个）';
		o.rmempty = false;

		o = s.option(form.ListValue, 'interface', '指定出口');
		var added = {};
		ifaces.forEach(function(it) {
			o.value(it.name, it.name + (it.device ? (' (' + it.device + ')') : ''));
			added[it.name] = true;
		});
		if (Object.keys(added).length === 0) {
			o.value('wan', 'wan');
			o.value('wan2', 'wan2');
		}
		o.rmempty = false;

		o = s.option(form.ListValue, 'family', '协议栈');
		o.value('ipv4', '仅 IPv4');
		o.value('ipv6', '仅 IPv6');
		o.value('both', '双栈 (IPv4+IPv6)');
		o.default = 'ipv4';
		o.rmempty = false;

		o = s.option(form.Value, 'dns_server', '独立 DNS（可选）');
		o.placeholder = '留空使用全局 DNS';
		o.modalonly = true;
		o.rmempty = true;

		o = s.option(form.DummyValue, '_status', '实时生效状态');
		o.modalonly = false;
		o.textvalue = function(section_id) {
			return formatRuleRuntime(statusMap[section_id]);
		};
		o.renderWidget = function(section_id) {
			return formatRuleRuntime(statusMap[section_id]);
		};

		var self = this;
		var doSync = function() {
			return callSync().then(function() {
				ui.addNotification(null, E('p', 'WAN 路由同步完成'), 'info');
				window.location.reload();
			}).catch(function(err) {
				ui.addNotification(null, E('p', '同步失败: ' + (err.message || err)), 'error');
			});
		};

		return m.render().then(function(mapEl) {
			var header = renderStatusHeader.call(self, statusData, doSync);
			return E('div', {}, [ header, mapEl ]);
		});
	},

	handleSaveApply: function(ev, mode) {
		return this.handleSave(ev).then(function() {
			return ui.changes.apply(mode == '0');
		}).then(function() {
			return callSync();
		}).then(function() {
			ui.addNotification(null, E('p', '配置已保存并重新同步 WAN 路由'), 'info');
			window.location.reload();
		}).catch(function(err) {
			ui.addNotification(null, E('p', '应用失败: ' + (err.message || err)), 'error');
		});
	}
});
