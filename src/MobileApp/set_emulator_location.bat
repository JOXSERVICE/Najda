@echo off
REM Set Android emulator location to Egyptian cities
REM Usage: set_emulator_location.bat <city>
REM Cities: cairo, alexandria, giza, luxor, aswan, portsaid

set CITY=%1
if "%CITY%"=="" (
    echo Usage: set_emulator_location.bat ^<city^>
    echo Available cities: cairo, alexandria, giza, luxor, aswan, portsaid
    exit /b 1
)

if "%CITY%"=="cairo" (
    echo 🏙️ Setting location to Cairo, Egypt...
    adb emu geo fix 31.2357 30.0444
    goto :success
)

if "%CITY%"=="alexandria" (
    echo 🌊 Setting location to Alexandria, Egypt...
    adb emu geo fix 29.9187 31.2001
    goto :success
)

if "%CITY%"=="giza" (
    echo 🏛️ Setting location to Giza, Egypt...
    adb emu geo fix 31.2118 29.9870
    goto :success
)

if "%CITY%"=="luxor" (
    echo 🏺 Setting location to Luxor, Egypt...
    adb emu geo fix 32.6396 25.6872
    goto :success
)

if "%CITY%"=="aswan" (
    echo ⛵ Setting location to Aswan, Egypt...
    adb emu geo fix 32.8998 24.0889
    goto :success
)

if "%CITY%"=="portsaid" (
    echo ⚓ Setting location to Port Said, Egypt...
    adb emu geo fix 32.3019 31.2653
    goto :success
)

echo ❌ Unknown city: %CITY%
echo Available cities: cairo, alexandria, giza, luxor, aswan, portsaid
exit /b 1

:success
echo ✅ Location set to %CITY%
echo 📱 Open your app and check the coordinates!
pause
