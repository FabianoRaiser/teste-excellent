#!/bin/sh
set -e

if [ "$RUN_SEED" = "true" ]; then
  echo "Running database seed..."
  yarn seed || echo "Seed failed or already applied, continuing..."
fi

echo "Starting application..."
exec "$@"
