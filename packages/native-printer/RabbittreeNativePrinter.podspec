Pod::Spec.new do |s|
  s.name = 'RabbittreeNativePrinter'
  s.version = '0.1.0'
  s.summary = 'RabbitTree system print bridge'
  s.homepage = 'https://github.com/DWAA1660/rabittree'
  s.author = 'RabbitTree'
  s.source = { :git => s.homepage, :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.swift'
  s.ios.deployment_target = '14.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.9'
end
