"""S4 etiketleri için keşif analizi (ön kayıtlı değil; test koşusundan sonra, 30 Aralık).

Rapor 4.5 ve Bölüm 5'teki üç sayıyı üretir:

1. Zemberek'in tanımadığı, etiketi kelime sonu tablosundan (``guess_suffix_tag``) gelen kelime
   sayısı, test ve eğitim cümlelerinde ayrı ayrı.
2. Eğitim cümlelerindeki farklı etiket birleşimi sayısı.
3. Test cümlelerindeki etiketli kelimelerden, birleşimi eğitimde 10'dan az geçenlerin sayısı.

Etiketler S4'ün kendi yoluyla hesaplanır (cümle bağlamıyla ``tag_sentence``, ``SUFFIX_TAGS``
sırası); bölme ``build_corpus`` ile aynıdır (``Corpus.split``, tohum 42).

Kullanım (``backend/`` içinden, sanal ortam etkin)::

    python scripts/kesif_s4_etiketler.py
"""

from __future__ import annotations

import argparse
import collections
from pathlib import Path

from gaze_aac.data.corpus import Corpus
from gaze_aac.nlp.morphology import ZemberekTagger
from gaze_aac.nlp.schemes import SUFFIX_TAGS, order_tags, tokenize

RARE_BELOW = 10


def main() -> None:
    parser = argparse.ArgumentParser(description="S4 etiketleri için keşif analizi")
    parser.add_argument("--corpus", type=Path, default=Path("../data/corpus/aac_sentences.jsonl"))
    args = parser.parse_args()

    train, _val, test = Corpus.load(args.corpus).split()
    unknown: list[str] = []

    def record(word: str) -> str:
        unknown.append(word)
        return ""

    tagger = ZemberekTagger(SUFFIX_TAGS, fallback=record)

    def tags_of(text: str) -> list[str]:
        raw = [str(tag) for tag in tagger.tag_sentence(tokenize(text))]
        return ["+".join(t for t in order_tags(tag.split("+")) if t in SUFFIX_TAGS) for tag in raw]

    test_tags = [tags_of(entry.text) for entry in test.entries]
    unknown_test = len(unknown)
    unknown.clear()
    train_counts: collections.Counter[str] = collections.Counter()
    for entry in train.entries:
        train_counts.update(tag for tag in tags_of(entry.text) if tag)
    unknown_train = len(unknown)

    tagged = [tag for tags in test_tags for tag in tags if tag]
    rare = [tag for tag in tagged if train_counts[tag] < RARE_BELOW]
    print(f"Bölme: eğitim {len(train.entries)}, test {len(test.entries)} cümle")
    print(f"Tanınmayan kelime (kelime sonu tablosu): test {unknown_test}, eğitim {unknown_train}")
    print(f"Eğitimde farklı etiket birleşimi: {len(train_counts)}")
    print(
        f"Testte etiketli kelime: {len(tagged)}; birleşimi eğitimde {RARE_BELOW}'dan az geçen: "
        f"{len(rare)} {dict(collections.Counter(rare))}"
    )


if __name__ == "__main__":
    main()
