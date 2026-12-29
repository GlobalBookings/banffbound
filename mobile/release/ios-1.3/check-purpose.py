"""Require the purpose strings referenced by the shipped iOS dependencies."""
from pathlib import Path
import plistlib
import sys


def validate(plist):
    required = {
        "NSMotionUsageDescription": ("motion", "walking", "driving"),
        "NSLocationWhenInUseUsageDescription": ("near",),
        "NSCalendarsUsageDescription": ("calendar",),
        "NSCalendarsWriteOnlyAccessUsageDescription": ("calendar",),
    }
    for key, words in required.items():
        value = plist.get(key)
        if not isinstance(value, str) or not all(word in value.lower() for word in words):
            raise ValueError(f"Missing or incomplete purpose string for {key}")
    for key in ("NSLocationAlwaysUsageDescription", "NSLocationAlwaysAndWhenInUseUsageDescription",
                "NSCalendarsFullAccessUsageDescription", "NSRemindersFullAccessUsageDescription"):
        if key in plist:
            raise ValueError(f"Unexpected permission in this release: {key}")
    return True


if __name__ == "__main__":
    data = plistlib.loads(Path(sys.argv[1]).read_bytes())
    validate(data)
    print("Verified calendar, foreground location and motion purpose strings.")
