# luci-app-wanroute

轻量级 OpenWrt / ImmortalWrt **多 WAN 域名 / IP / CIDR 路由分流** LuCI 插件。

与 `mwan3` / `pbr` 等基于防火墙打标（`iptables`/`nftables`）和 `dnsmasq nftset` 的方案不同，`luci-app-wanroute` 直接在内核路由表使用独立协议号（`proto 199`）下发路由，**零防火墙侵入、零 eBPF/透明代理冲突**，特别适合搭配 `dae`、`honk`、`mihomo`、`sing-box` 等代理内核的多宽带路由环境。

## 核心特性

- **支持域名 + IP + CIDR**：单条规则可填写域名（支持 DDNS 定时追踪）、单个 IPv4/IPv6 或 CIDR 网段，也支持用逗号/空格分隔填写多个目标。
- **零冲突纯路由实现**：使用独立内核路由协议号 `proto 199`，不修改 `nftables`/`iptables`，不依赖 `dnsmasq nftset`，即使代理内核直连外部 DNS 也能 100% 命中。
- **自动容灾与自愈**：
  - 指定 WAN 出口离线时，对应路由自动移除/失效，流量无缝回落到系统默认 WAN；
  - 通过 `/etc/hotplug.d/iface/95-wanroute` 钩子，PPPoE 重新拨号或接口状态变化时自动重新下发路由；
  - 通过定时任务（默认 5 分钟）自动追踪域名 IP 变化，采用增量替换（`ip route replace`）避免刷断现有连接。
- **现代 LuCI JS 图形界面**：位于 **网络 → WAN 域名路由**，实时展示各 WAN 接口在线状态与 IP、已生效路由数量、每条规则解析到的 IP 及内核实际命中的出口设备，支持一键同步。

## 环境要求

- OpenWrt 23.05+ / ImmortalWrt（现代 LuCI JS 前端）
- `ip-full`（`iproute2`）、`jsonfilter`、`nslookup`、`ubus`（OpenWrt 默认或常规固件均已内置）

## 快速安装

### 方式一：在本地电脑一键部署到路由器

```bash
git clone https://github.com/Yangrixiao/luci-app-wanroute.git
cd luci-app-wanroute
./install.sh root@192.168.1.1
```

> 若路由器上已存在 `/etc/config/wanroute`，安装脚本会自动保留原有配置。

### 方式二：在路由器 SSH 内直接安装

```sh
wget -O /tmp/wanroute.tar.gz https://github.com/Yangrixiao/luci-app-wanroute/archive/refs/heads/main.tar.gz
mkdir -p /tmp/wanroute-src
tar -xzf /tmp/wanroute.tar.gz -C /tmp/wanroute-src --strip-components=1
[ -f /etc/config/wanroute ] && cp /etc/config/wanroute /tmp/wanroute.cfg.bak
cp -a /tmp/wanroute-src/files/* /
[ -f /tmp/wanroute.cfg.bak ] && mv /tmp/wanroute.cfg.bak /etc/config/wanroute
chmod 755 /usr/bin/wanroute-sync /etc/init.d/wanroute /etc/hotplug.d/iface/95-wanroute /usr/libexec/rpcd/luci.wanroute
/etc/init.d/wanroute enable
/etc/init.d/rpcd restart
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache /tmp/wanroute.tar.gz /tmp/wanroute-src
/usr/bin/wanroute-sync
```

安装完成后刷新（或重新登录）LuCI 后台，在 **网络 → WAN 域名路由** 中配置规则即可。

## UCI 配置示例（`/etc/config/wanroute`）

```text
config global 'main'
	option enabled '1'
	option dns_server '223.5.5.5'
	option sync_interval '5'

config rule 'node_a'
	option enabled '1'
	option name 'node-a'
	option target 'example.com'
	option interface 'wan2'
	option family 'ipv4'

config rule 'static_ips'
	option enabled '1'
	option name 'static-ips'
	option target '1.1.1.1, 8.8.8.8/32'
	option interface 'wan2'
	option family 'ipv4'
```

## 常用调试命令

```sh
# 手动触发同步
/usr/bin/wanroute-sync

# 查看本插件下发的所有内核路由
ip -4 route show proto 199
ip -6 route show proto 199

# 验证某目标 IP 实际走的出口
ip -4 route get 1.1.1.1

# 查看 RPC 状态输出
ubus call luci.wanroute status
```

## 卸载

```bash
./uninstall.sh root@192.168.1.1
```

卸载会自动清空所有 `proto 199` 路由并移除定时任务（保留 `/etc/config/wanroute` 备份）。

## License

[MIT](LICENSE)
