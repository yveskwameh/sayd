# Sayd release rules (R8 turned on 20 Nov 2026).
# Shrink and optimise, but keep names, so Sentry crash reports and logs stay readable
# without uploading the mapping file to Sentry. Play still gets mapping.txt in the bundle.
-dontobfuscate
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod

# Libraries used here (Compose, Sentry, Credential Manager, Google ID) ship their own consumer rules.
# Activities, services and the accessibility service are kept through the manifest.
