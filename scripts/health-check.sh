#!/bin/bash

# OmniFlow Health Check Script
# Verifies all system components are functioning correctly

set -e

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

print_check() { echo -e "${YELLOW}[CHECK]${NC} $1"; }
print_ok() { echo -e "${GREEN}[OK]${NC} $1"; }
print_fail() { echo -e "${RED}[FAIL]${NC} $1"; }

ERRORS=0

echo "================================"
echo "OmniFlow Health Check"
echo "================================"
echo ""

# Check Docker
print_check "Docker service..."
if systemctl is-active --quiet docker 2>/dev/null; then
    print_ok "Docker is running"
else
    print_fail "Docker is not running"
    ((ERRORS++))
fi

# Check containers
print_check "OmniFlow container..."
if docker ps | grep -q omniflow-app; then
    print_ok "Container is running"
else
    print_fail "Container is not running"
    ((ERRORS++))
fi

# Check HTTP response
print_check "HTTP response..."
if curl -s -o /dev/null -w "%{http_code}" http://localhost/health | grep -q "200"; then
    print_ok "HTTP endpoint responding"
else
    print_fail "HTTP endpoint not responding"
    ((ERRORS++))
fi

# Check SSL (if configured)
print_check "SSL certificate..."
if [ -f /etc/letsencrypt/live/*/fullchain.pem ]; then
    EXPIRY=$(openssl x509 -enddate -noout -in /etc/letsencrypt/live/*/fullchain.pem 2>/dev/null | cut -d= -f2)
    if [ -n "$EXPIRY" ]; then
        print_ok "SSL valid until: $EXPIRY"
    fi
else
    echo -e "${YELLOW}[INFO]${NC} SSL not configured"
fi

# Check disk space
print_check "Disk space..."
DISK_USAGE=$(df -h / | awk 'NR==2 {print $5}' | sed 's/%//')
if [ "$DISK_USAGE" -lt 80 ]; then
    print_ok "Disk usage: ${DISK_USAGE}%"
else
    print_fail "Disk usage high: ${DISK_USAGE}%"
    ((ERRORS++))
fi

# Check memory
print_check "Memory usage..."
MEM_USAGE=$(free | grep Mem | awk '{print int($3/$2 * 100)}')
if [ "$MEM_USAGE" -lt 90 ]; then
    print_ok "Memory usage: ${MEM_USAGE}%"
else
    print_fail "Memory usage high: ${MEM_USAGE}%"
    ((ERRORS++))
fi

# Check firewall
print_check "Firewall..."
if command -v ufw &> /dev/null && ufw status | grep -q "active"; then
    print_ok "UFW firewall is active"
elif command -v firewall-cmd &> /dev/null && firewall-cmd --state 2>/dev/null | grep -q "running"; then
    print_ok "Firewalld is active"
else
    echo -e "${YELLOW}[WARN]${NC} No firewall detected"
fi

echo ""
echo "================================"
if [ $ERRORS -eq 0 ]; then
    echo -e "${GREEN}All checks passed!${NC}"
    exit 0
else
    echo -e "${RED}$ERRORS check(s) failed${NC}"
    exit 1
fi
