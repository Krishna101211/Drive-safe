"""Contact names by sound (Indian accents, Hindi or English letters) and clean dictated messages."""
import pytest

from app.nlu.names import clean_message, match_names, sound_key, to_latin

CONTACTS = [["Rahul Sharma"], ["Mummy"], ["Papa"], ["Sanket Patil"], ["Vaibhav Kulkarni"], ["Shreyas Deshmukh"],
            ["Aditya Jadhav"], ["Priyanka"], ["Ramesh Kumar", "रमेश कुमार"], ["Ramesh Patil", "रमेश पाटिल"]]
NAMES = [c[0] for c in CONTACTS]


def found(q):
    return [NAMES[i] for i in match_names(q, CONTACTS)]


@pytest.mark.parametrize("word,latin", [("राहुल", "raahul"), ("श्रेयस", "shreyas"), ("आदित्य", "aaditya"), ("वैभव", "vaibhav")])
def test_devanagari_to_english_letters(word, latin):
    assert to_latin(word) == latin


@pytest.mark.parametrize("a,b", [("Shreyas", "श्रेयस"), ("Rahul", "Raahul"), ("Vaibhav", "Vaibhaw"), ("Aditya", "आदित्य")])
def test_same_sound_same_key(a, b):
    assert sound_key(a) == sound_key(b)


@pytest.mark.parametrize("said,expected", [
    ("Rahul", ["Rahul Sharma"]),
    ("राहुल", ["Rahul Sharma"]),          # Hindi letters, contact saved in English
    ("Shrayas", ["Shreyas Deshmukh"]),    # accent / speech-to-text spelling
    ("श्रेयस", ["Shreyas Deshmukh"]),
    ("Vebhav", ["Vaibhav Kulkarni"]),
    ("वैभव", ["Vaibhav Kulkarni"]),
    ("Adity", ["Aditya Jadhav"]),
    ("मम्मी", ["Mummy"]),
    ("Priyanka ji", ["Priyanka"]),         # "ji" is ignored
    ("Sanket Patil", ["Sanket Patil"]),
])
def test_finds_contact_by_sound(said, expected):
    assert found(said) == expected


def test_two_close_names_both_come_back_so_driveSafe_asks_which():
    assert sorted(found("Ramesh")) == ["Ramesh Kumar", "Ramesh Patil"]


def test_unknown_name_finds_nobody():
    assert found("Kavita") == []


@pytest.mark.parametrize("message,contact,clean", [
    ("मम्मी को बोलो खाना रख देना", "Mummy", "खाना रख देना"),
    ("Rahul ko bolo main 5 minute mein aa raha hoon", "Rahul Sharma", "main 5 minute mein aa raha hoon"),
    ("sanket ko message karo ki gate pe hoon", "Sanket Patil", "gate pe hoon"),
    ("Send a message to Sanket saying I am on the way", "Sanket Patil", "I am on the way"),
    ("main late ho jaunga", "Rahul Sharma", "main late ho jaunga"),        # already clean: unchanged
    ("खाना रख देना बोल दो", "Mummy", "खाना रख देना"),                        # verb at the end
])
def test_message_without_person_and_command(message, contact, clean):
    assert clean_message(message, contact) == clean


@pytest.mark.parametrize("message,contact", [("Rahul", "Rahul Sharma"), ("message karo", "Rahul Sharma"), ("", "Papa"), (None, "Papa")])
def test_nothing_left_to_send_means_ask_what_to_write(message, contact):
    assert clean_message(message, contact) is None


def test_message_keeps_a_ko_that_belongs_to_the_text():
    # "usko" / "unko" inside the message is not the person we are sending to
    assert clean_message("unko bolo main aa raha hoon", "Rahul Sharma") == "unko bolo main aa raha hoon"


def test_a_two_letter_fragment_does_not_pick_a_contact():
    # speech-to-text cut the name to "पे": it must not guess "Atharva Amrutkar (Peth)"
    assert match_names("पे", [["Atharva Amrutkar ( Peth)"], ["Rahul Sharma"]]) == []
    assert found("Ra") == []          # too short to choose
    assert found("Rah") == ["Rahul Sharma"]


def test_the_exact_name_wins_over_longer_ones():
    names = [["Aditya Zope College"], ["Aditya Zope Qspider"], ["Aditya Zope Gym"], ["Aditya Zope"]]
    assert match_names("आदित्य झोपे", names) == [3]
    assert match_names("सिर्फ आदित्य झोपे", names) == [3]        # "सिर्फ" (only) is ignored
    assert match_names("Aditya Zope Gym", names) == [2]
    assert sorted(match_names("Aditya", names)) == [0, 1, 2, 3]   # still asks which one
