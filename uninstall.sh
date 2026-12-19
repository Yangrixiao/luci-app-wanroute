#!/usr/bin/env bash
# Uninstall luci-app-wanroute from an OpenWrt / ImmortalWrt router
# Usage: ./uninstall.sh [root@192.168.1.1]
set -euo pipefail

TARGET="${1:-root@192.168.1.1}"
ssh -o StrictHostKeyChecking=accept-new "$TARGET" '
  /usr/bin/wanroute-sync --flush 2>/dev/null || true
  /etc/init.d/wanroute disable 2>/dev/null || true
  rm -f /etc/init.d/wanroute \
        /etc/hotplug.d/iface/95-wanroute \
        /usr/bin/wanroute-sync \
        /usr/libexec/rpcd/luci.wanroute \
        /usr/share/luci/menu.d/luci-app-wanroute.json \
        /usr/share/rpcd/acl.d/luci-app-wanroute.json \
        /tmp/wanroute-status.json
  rm -rf /www/luci-static/resources/view/wanroute
  /etc/init.d/rpcd restart
  rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
  echo "Uninstalled luci-app-wanroute (kept /etc/config/wanroute as backup)."
'
