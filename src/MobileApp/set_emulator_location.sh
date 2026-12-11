#!/bin/bash

# Set Android emulator location to Egyptian cities
# Usage: ./set_emulator_location.sh <city>
# Cities: cairo, alexandria, giza, luxor, aswan, portsaid

CITY=${1:-}
if [ -z "$CITY" ]; then
    echo "Usage: ./set_emulator_location.sh <city>"
    echo "Available cities: cairo, alexandria, giza, luxor, aswan, portsaid"
    exit 1
fi

case $CITY in
    "cairo")
        echo "🏙️ Setting location to Cairo, Egypt..."
        adb emu geo fix 31.2357 30.0444
        ;;
    "alexandria")
        echo "🌊 Setting location to Alexandria, Egypt..."
        adb emu geo fix 29.9187 31.2001
        ;;
    "giza")
        echo "🏛️ Setting location to Giza, Egypt..."
        adb emu geo fix 31.2118 29.9870
        ;;
    "luxor")
        echo "🏺 Setting location to Luxor, Egypt..."
        adb emu geo fix 32.6396 25.6872
        ;;
    "aswan")
        echo "⛵ Setting location to Aswan, Egypt..."
        adb emu geo fix 32.8998 24.0889
        ;;
    "portsaid")
        echo "⚓ Setting location to Port Said, Egypt..."
        adb emu geo fix 32.3019 31.2653
        ;;
    *)
        echo "❌ Unknown city: $CITY"
        echo "Available cities: cairo, alexandria, giza, luxor, aswan, portsaid"
        exit 1
        ;;
esac

echo "✅ Location set to $CITY"
echo "📱 Open your app and check the coordinates!"
