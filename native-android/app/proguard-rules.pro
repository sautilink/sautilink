# Android entry points are retained by the generated manifest rules. Dependencies
# supply their own consumer rules. Our JSON fields are read explicitly, without
# reflective serialization, so app-wide keep rules would only prevent optimization.
# Add narrowly scoped rules here if a tested dynamic entry point requires them.
