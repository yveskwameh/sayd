# Sayd release rules (R8 turned on 20 Nov 2026).
# Libraries are shrunk and obfuscated, so Play's DEX optimisation check passes (obfuscation was 0% on 0.1.9 and
# Play wants at least 25%). Sayd's own classes keep their names (they can still be shrunk), so Sentry crash reports
# stay readable in Sayd's code without uploading the mapping file to Sentry. Play gets mapping.txt in the bundle and
# shows every frame readable in Android vitals.
-keepnames class com.yveskwameh.sayd.** { *; }
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod

# Libraries used here (Compose, Sentry, Credential Manager, Google ID, Play Billing) ship their own consumer rules.
# Activities, services and the accessibility service are kept through the manifest.
