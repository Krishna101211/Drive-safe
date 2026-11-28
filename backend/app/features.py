"""What each version switches on. Code for later versions is never deleted, only switched off."""
from __future__ import annotations

FEATURES: dict[str, dict[str, bool]] = {
    "v1": {"navigation": True, "call": False, "telegram": False, "work_apps": False, "rides": False},
    "v2": {"navigation": True, "call": True, "telegram": True, "work_apps": False, "rides": True},
    "v3": {"navigation": True, "call": True, "telegram": True, "work_apps": True, "rides": True},
}

RELEASE_DEFAULT = "v2"  # v2 = maps + calls + Telegram messages

# Demo order until v3 reads real orders (share-to-DriveSafe / partner APIs).
# pickup = where the rider collects the parcel / passenger; address = drop (the customer).
DEMO_JOB = {"customer_name": "Ramesh", "address": "Shivajinagar, Pune",
            "pickup_name": "Vaishali Restaurant", "pickup_address": "Vaishali Restaurant, FC Road, Pune",
            "customer_phone": "+919999900000"}  # fake number for the demo

# Demo address book (the Android app sends the rider's own contacts in profile.contacts instead).
# Each name has Hindi spellings so "रमेश को कॉल करो" matches "Ramesh".
DEMO_CONTACTS = [
    {"name": "Ramesh Kumar", "aliases": ["रमेश कुमार"], "phone": "+919999900001"},
    {"name": "Ramesh Patil", "aliases": ["रमेश पाटिल"], "phone": "+919999900002"},
    {"name": "Priya Sharma", "aliases": ["प्रिया शर्मा"], "phone": "+919999900003"},
]


def features_for(release: str) -> dict[str, bool]:
    return FEATURES.get(release, FEATURES[RELEASE_DEFAULT])
