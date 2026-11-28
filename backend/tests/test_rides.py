"""v3 rides: the cab app opens with the drop filled in, only after हाँ. DriveSafe never books by itself."""
import pytest

from app.features import features_for
from app.nlu.rules import ride_request
from tests.test_engine import talk


@pytest.mark.parametrize("said,app,dest", [
    ("Uber se Shivajinagar chalo", "uber", "Shivajinagar"),
    ("उबर से स्वारगेट जाना है", "uber", "स्वारगेट"),
    ("cab book karo Hinjewadi ke liye", None, "Hinjewadi"),
    ("book a cab to Koregaon Park", None, "Koregaon Park"),
    ("ola book karo airport", "ola", "airport"),
    ("Uber kholo", "uber", None),
    ("rapido bulao", "rapido", None),
])
def test_cab_requests(said, app, dest):
    assert ride_request(said) == {"app": app, "destination": dest}


@pytest.mark.parametrize("said", ["mujhe bike se Hinjewadi jana hai", "customer ko call karo", "Rahul ko bolo main aa raha hoon"])
def test_routes_calls_and_messages_are_not_cab_requests(said):
    assert ride_request(said) is None


def test_uber_opens_with_the_drop_filled_in_only_after_yes():
    _, card, done = talk("Uber se Shivajinagar chalo", "haan", lang="hinglish", platform="android")
    assert card.action is None and card.expect == "confirm"          # nothing opens before हाँ
    assert card.reply == "Shivajinagar के लिए Uber खोलूँ?"
    assert card.ui.card.icon == "ride" and card.ui.card.subtitle == "Uber"
    a = done.action
    assert a.type == "ride" and a.app_package == "com.ubercab"
    assert a.android_uri.startswith("uber://?action=setPickup&pickup=my_location&dropoff%5Bnickname%5D=Shivajinagar")
    assert "dropoff%5Bformatted_address%5D=Shivajinagar%2C%20Pune" in a.android_uri
    assert a.fallback_url == "https://play.google.com/store/apps/details?id=com.ubercab"
    assert done.ui.screen == "handoff" and done.ui.handoff.icon == "ride"
    assert done.reply == "Uber खोल रहा हूँ। Confirm दबाइए।"


def test_no_on_the_card_opens_nothing():
    _, _, r = talk("Uber se Shivajinagar chalo", "nahi", lang="hinglish")
    assert r.action is None


def test_open_the_app_without_a_destination():
    _, r = talk("Ola kholo", lang="hinglish")
    assert r.action.type == "ride" and r.action.app_package == "com.olacabs.customer" and r.action.android_uri == ""
    assert r.reply == "Ola खोल रहा हूँ।"


def test_rides_are_off_in_v1():
    _, r = talk("Uber se Shivajinagar chalo", features=features_for("v1"))
    assert r.action is None or r.action.type != "ride"


@pytest.mark.parametrize("said,dest", [
    ("शिवाजी नगर जाने के लिए उबर बुक करो", "शिवाजी नगर"),
    ("Uber se Shivajinagar jana hai", "Shivajinagar"),
    ("mujhe Hinjewadi jaane ke liye cab chahiye", "Hinjewadi"),
    ("I want to go to Baner by Uber", "Baner"),
])
def test_verb_forms_are_not_part_of_the_place(said, dest):
    assert ride_request(said)["destination"] == dest
