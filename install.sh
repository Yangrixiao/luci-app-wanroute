#!/usr/bin/env bash
# Deploy luci-app-wanroute to an OpenWrt / ImmortalWrt router
# Usage: ./install.sh [root@192.168.1.1]
set -euo pipefail

TARGET="${1:-root@192.168.1.1}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Packaging files from $SCRIPT_DIR/files ..."
COPYFILE_DISABLE=1 tar -C "$SCRIPT_DIR/files" -czf /tmp/luci-app-wanroute.tar.gz .

echo "Uploading and installing to $TARGET ..."
scp -o StrictHostKeyChecking=accept-new /tmp/luci-app-wanroute.tar.gz "$TARGET:/tmp/luci-app-wanroute.tar.gz"
ssh -o StrictHostKeyChecking=accept-new "$TARGET" '
  set -e
  if [ -f /etc/config/wanroute ]; then
    cp /etc/config/wanroute /tmp/wanroute.cfg.bak
  fi
  tar -xzf /tmp/luci-app-wanroute.tar.gz -C /
  if [ -f /tmp/wanroute.cfg.bak ]; then
    mv /tmp/wanroute.cfg.bak /etc/config/wanroute
  fi
  rm -f /tmp/luci-app-wanroute.tar.gz
  chmod 755 /usr/bin/wanroute-sync /etc/init.d/wanroute /etc/hotplug.d/iface/95-wanroute /usr/libexec/rpcd/luci.wanroute
  chmod 644 /etc/config/wanroute /usr/share/luci/menu.d/luci-app-wanroute.json /usr/share/rpcd/acl.d/luci-app-wanroute.json /www/luci-static/resources/view/wanroute/main.js
  /etc/init.d/wanroute enable
  if [ -f /etc/config/ucitrack ]; then
    uci -q delete ucitrack.wanroute || true
    uci set ucitrack.wanroute='wanroute'
    uci set ucitrack.wanroute.init='wanroute'
    uci commit ucitrack
  fi
  /etc/init.d/rpcd restart
  rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
  /usr/bin/wanroute-sync
  echo "=== INSTALLED & SYNCED ==="
  cat /tmp/wanroute-status.json
'
rm -f /tmp/luci-app-wanroute.tar.gz
