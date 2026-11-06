# Screen 09-limit-sheet

Purpose: shown once a week when Free's 4,000 cloud words run out: private mode until Monday compared with Pro, Upgrade. Cards hug their text, never stretch.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## AccountViews.swift (LimitSheet)

#### LimitSheet (AccountViews.swift:1107)
 1113      var body: some View {
 1114          ZStack {
 1116                  .ignoresSafeArea()
 1117                  .contentShape(Rectangle())
 1118                  .onTapGesture { dismiss() }
 1120              VStack(spacing: 0) {
 1121                  ZStack {
 1122                      Ring(progress: 1, color: Palette.accent, lineWidth: 7)
 1123                      Text(Account.weeklyCloudWords.grouped).font(.geist(15, .semibold))
 1125                  .frame(width: 80, height: 80)
 1126                  .scaleEffect(shown ? 1 : 0.5)
 1127                  .padding(.bottom, 14)
 1129                  Text("This week's cloud words\nare used up")
 1130                      .font(.serif(26))
 1131                      .tracking(-0.4)
 1132                      .multilineTextAlignment(.center)
 1133                      .fixedSize(horizontal: false, vertical: true)
 1134                      .padding(.bottom, 10)
 1136                  Text(message)
 1137                      .font(.geist(14))
 1138                      .foregroundStyle(Palette.muted)
 1139                      .multilineTextAlignment(.center)
 1140                      .lineSpacing(3)
 1141                      .fixedSize(horizontal: false, vertical: true)
 1142                      .padding(.bottom, 18)
 1144                  HStack(alignment: .top, spacing: 10) {
 1145                      compare(icon: "hi-laptop", title: Text("Private mode"), pro: false,
 1147                      compare(icon: "hi-cloud", title: Text("Sayd"), pro: true,
 1151                  .fixedSize(horizontal: false, vertical: true)
 1152                  .padding(.bottom, 18)
 1154                  Button {
 1158                      Text("Upgrade to Pro, \(Pricing.monthlyText)")
 1160                  .buttonStyle(BigButton(kind: .green))
 1162                  Button { dismiss() } label: {
 1163                      Text("Keep going in private mode")
 1164                          .font(.geist(13.5, .semibold))
 1165                          .foregroundStyle(Palette.muted)
 1166                          .frame(height: 36)
 1167                          .contentShape(Rectangle())
 1169                  .buttonStyle(.pointer)
 1170                  .padding(.top, 10)
 1172              .padding(28)
 1173              .frame(width: 440)
 1174              .background(RoundedRectangle(cornerRadius: 22).fill(Palette.surface))
 1175              .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Palette.line))
 1176              .shadow(color: .black.opacity(0.3), radius: 40, y: 24)
 1177              .scaleEffect(shown ? 1 : 0.88)
 1178              .offset(y: shown ? 0 : 24)
 1179              .opacity(shown ? 1 : 0)
 1185          .onAppear {
 1187              withAnimation(.spring(duration: 0.42, bounce: 0.32)) { shown = true }
 1203      private func compare(icon: String, title: Text, pro: Bool, text: String) -> some View {
 1204          VStack(alignment: .leading, spacing: 4) {
 1205              HugeIcon(icon, size: 15)
 1206                  .foregroundStyle(pro ? Palette.accentText : Palette.ink)
 1207                  .frame(width: 28, height: 28)
 1208                  .background(RoundedRectangle(cornerRadius: 8).fill(pro ? Palette.accentSoft : Palette.sunken))
 1209                  .padding(.bottom, 4)
 1210              HStack(spacing: 6) {
 1212                  if pro { ProBadge() }
 1214              Text(text)
 1215                  .font(.geist(12))
 1216                  .foregroundStyle(Palette.muted)
 1217                  .lineSpacing(2)
 1218                  .fixedSize(horizontal: false, vertical: true)
 1219              if pro { GuaranteeLine(compact: true).padding(.top, 4) }
 1221          .padding(12)
 1222          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
 1223          .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(pro ? Palette.accent : Palette.line))
 1227          withAnimation(.easeIn(duration: 0.16)) { shown = false }
