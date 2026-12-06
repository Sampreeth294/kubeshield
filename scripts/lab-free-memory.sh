#!/usr/bin/env bash
# Your laptop has ~5 GB RAM. Before a demo, this lists the biggest memory users
# among running containers so you can decide what to stop. It stops NOTHING.
echo "Running containers by memory usage:"
docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}' | sort -k2 -h -r
echo
echo "kind clusters: $(kind get clusters 2>/dev/null | tr '\n' ' ' || echo 'kind not installed')"
echo "To pause one for the demo:  docker stop <name>   (restart later with docker start <name>)"
free -h | head -2
