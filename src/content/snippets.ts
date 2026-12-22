/**
 * Canonical config snippets for the home lab, keyed by SnippetKey.
 *
 * Conventions:
 * - IPs, ports and interface names match the "Shared facts" table in PLAN.md.
 * - 203.0.113.0/24 is a documentation range (RFC 5737); it is not a real WAN IP.
 * - NIC names (enp1s0, enx...) are examples; yours will differ.
 * - No real secrets: anything in <angle brackets> is a placeholder.
 * - OPNsense is configured in its web GUI, so OPNsense snippets are written as
 *   "menu path + settings". Menu paths are for OPNsense 26.1.
 */
import type { Snippet, SnippetKey } from '../types';

export const snippets: Record<SnippetKey, Snippet> = {
  // ---------------------------------------------------------------- Proxmox
  proxmoxNetwork: {
    title: 'Proxmox: /etc/network/interfaces',
    lang: 'shell',
    code: `# /etc/network/interfaces on the Proxmox VE host (ifupdown2)
auto lo
iface lo inet loopback

# Built-in NIC. Example name: check yours with \`ip -br link\`.
auto enp1s0
iface enp1s0 inet manual

# USB NIC. USB adapters get MAC-based names like enx<mac>; yours will differ.
auto enx001122334455
iface enx001122334455 inet manual

# vmbr0 = LAN bridge on the built-in NIC.
# The host's management IP lives here (untagged = VLAN 10 on the switch).
# VLAN-aware so tagged VLAN 20 frames from the switch trunk reach the VM.
auto vmbr0
iface vmbr0 inet static
        address <host-management-IP>/24
        gateway 192.168.10.1
        bridge-ports enp1s0
        bridge-stp off
        bridge-fd 0
        bridge-vlan-aware yes
        bridge-vids 2-4094

# vmbr1 = WAN bridge on the USB NIC, cabled to the ARRIS modem.
# No IP on purpose: the host must never have an address on the internet side.
# Only the OPNsense VM (vtnet1) gets the public IP via ISP DHCP.
auto vmbr1
iface vmbr1 inet manual
        bridge-ports enx001122334455
        bridge-stp off
        bridge-fd 0

# Apply with: ifreload -a
#
# OPNsense VM NICs (qm config <vmid>), both VirtIO, no VLAN tag set:
#   net0: virtio=<mac>,bridge=vmbr0     -> vtnet0 (LAN + VLAN 20 trunk)
#   net1: virtio=<mac>,bridge=vmbr1     -> vtnet1 (WAN)`,
    note:
      'USB NICs are the weak link: use a solid chipset (e.g. Realtek RTL8153/RTL8156 or ASIX AX88179), a short cable, a rear USB 3 port, and disable USB autosuspend if the link drops. Leaving the VM NIC untagged on a VLAN-aware bridge lets the VM see untagged LAN plus tagged VLAN 20.',
  },

  // ---------------------------------------------------------------- OPNsense
  opnsenseInterfaces: {
    title: 'OPNsense: WAN and LAN',
    lang: 'opnsense',
    code: `Interfaces ▸ Assignments
  WAN  -> vtnet1   (VirtIO NIC on vmbr1, USB NIC, cabled to the modem)
  LAN  -> vtnet0   (VirtIO NIC on vmbr0, built-in NIC, cabled to switch Gi1/0/1)

Interfaces ▸ [WAN]
  Enable                      : checked
  IPv4 Configuration Type     : DHCP
  Block private networks      : checked
  Block bogon networks        : checked
  -> ISP DHCP hands out the public IP, e.g. 203.0.113.45 (documentation example)
     The ARRIS is a pure modem, so the public IP lands directly on vtnet1.

Interfaces ▸ [LAN]
  Enable                      : checked
  IPv4 Configuration Type     : Static IPv4
  IPv4 address                : 192.168.10.1 / 24
  IPv4 Upstream Gateway       : none (leave blank; never set a gateway on LAN)
  Block private networks      : unchecked (LAN *is* a private network)

Interfaces ▸ Settings
  Hardware CRC / TSO / LRO    : disabled (the defaults; recommended with VirtIO)`,
    note:
      'Cable modems often bind to the first MAC they see: after swapping what is plugged into the ARRIS, power-cycle the modem so OPNsense gets a lease.',
  },

  opnsenseOutboundNat: {
    title: 'OPNsense: outbound NAT',
    lang: 'opnsense',
    code: `Firewall ▸ NAT ▸ Outbound
  Mode: Automatic outbound NAT rule generation

  OPNsense generates the rules itself, one per internal subnet, roughly:
    Interface  Source             Translation
    WAN        192.168.10.0/24     WAN address (203.0.113.45)
    WAN        192.168.20.0/24    WAN address (203.0.113.45)   <- appears once
                                                                   the IOT interface exists
  Nothing to add for VLAN 20: automatic mode picks up every
  enabled internal interface's subnet.

# Illustrative pf equivalent (what the generated rule amounts to):
#   nat on vtnet1 inet from 192.168.10.0/24  to any -> (vtnet1) port 1024:65535
#   nat on vtnet1 inet from 192.168.20.0/24 to any -> (vtnet1) port 1024:65535`,
    note:
      'Only switch to Hybrid or Manual mode if you need custom rules (e.g. a static source port for a game console); Manual stops auto-adding new subnets.',
  },

  opnsenseVlan20: {
    title: 'OPNsense: VLAN 20 (IOT) + DHCP',
    lang: 'opnsense',
    code: `1) Create the VLAN device
Interfaces ▸ Devices ▸ VLAN  (older releases: Interfaces ▸ Other Types ▸ VLAN)
  Parent      : vtnet0 (LAN)
  VLAN tag    : 20
  Description : IOT
  -> OPNsense names the device itself (e.g. vlan01 or vtnet0_vlan20, depending
     on version). This explainer calls it vtnet0.20.

2) Assign it
Interfaces ▸ Assignments
  New interface: the VLAN 20 device  ->  Add  ->  rename OPTx to IOT

3) Address it
Interfaces ▸ [IOT]
  Enable                  : checked
  IPv4 Configuration Type : Static IPv4
  IPv4 address            : 192.168.20.1 / 24

4) DHCP for IOT
Services > Dnsmasq DNS & DHCP > DHCP ranges
  Interface : IOT
  Range     : 192.168.20.100 - 192.168.20.150`,
    note:
      'The tagged frames only arrive if the switch trunks VLAN 20 on Gi1/0/1 and the Proxmox bridge vmbr0 is VLAN-aware.',
  },

  opnsenseIotRules: {
    title: 'OPNsense: IOT firewall rules',
    lang: 'opnsense',
    code: `Firewall > Rules > IOT   (top to bottom, first match wins)

  #  Action  Source    Destination               Description
  1  Pass    IOT net   IOT address, port 53      DNS to the firewall
  2  Block   IOT net   LAN net                   No IoT into the Trusted LAN
  3  Block   IOT net   LAB net                   No IoT into the lab
  4  Block   IOT net   MGMT net                  No IoT into management
  5  Block   IOT net   GUEST net                 No IoT into guest
  6  Block   IOT net   RFC1918 alias (logged)    All other private ranges
  7  Block   IOT net   100.64.0.0/10             Carrier-grade NAT range
  8  Pass    IOT net   any                       Internet (vendor cloud)`,
    note:
      'The DNS pass has to sit above the private-network blocks, and the internet pass has to stay last.',
  },

  // ---------------------------------------------------------------- Cisco IOS XE
  iosBaseline: {
    title: 'Catalyst 3650: baseline',
    lang: 'ios',
    code: `! Cisco Catalyst 3650-24PS (WS-C3650-24PS), IOS XE, global config mode
hostname SW01
!
vlan 10
 name Trusted-LAN
vlan 20
 name IoT-GrowTent
vlan 30
 name Guest
vlan 40
 name Lab-Server
vlan 99
 name Management
!
interface Vlan99
 description Switch management
 ip address 192.168.99.2 255.255.255.0
 no shutdown
!
ip default-gateway 192.168.99.1
end
! Save (privileged EXEC)
copy running-config startup-config`,
    note:
      'ip default-gateway only applies when ip routing is off (check: show running-config | include ip routing). The switch stays layer 2; OPNsense routes between VLANs.',
  },

  iosPort1Trunk: {
    title: 'Gi1/0/1: trunk to OPNsense',
    lang: 'ios',
    code: `interface GigabitEthernet1/0/1
 description Trunk to OPNsense
 switchport mode trunk
 switchport trunk native vlan 10
 switchport trunk allowed vlan 10,20,30,40,99
end
!
! Verify
show interfaces trunk`,
    note:
      'No "switchport trunk encapsulation dot1q" on a 3650: it only supports 802.1Q, so the command does not exist. VLAN 10 is untagged (native); the others arrive at OPNsense tagged.',
  },

  iosOrbiPort: {
    title: 'Gi1/0/4: trunk to the Orbi (yellow)',
    lang: 'ios',
    code: `interface GigabitEthernet1/0/4
 description Orbi AP (yellow)
 switchport mode trunk
 switchport trunk native vlan 10
 switchport trunk allowed vlan 10,20,30
end`,
    note:
      'This Orbi cannot map a WiFi network to a VLAN, so its WiFi clients land on the native VLAN, 10.',
  },

  iosPcPort: {
    title: 'Gi1/0/2: access port to the PC (grey)',
    lang: 'ios',
    code: `interface GigabitEthernet1/0/2
 description PC (grey)
 switchport mode access
 switchport access vlan 10
 spanning-tree portfast
end`,
    note: 'The PC gets 192.168.10.125 from OPNsense DHCP (or a reservation) on VLAN 10.',
  },

  iosTentAccessPort: {
    title: 'Gi1/0/3: access port to the tent hub (VLAN 20)',
    lang: 'ios',
    code: `interface GigabitEthernet1/0/3
 description Grow tent hub (IOT)
 switchport mode access
 switchport access vlan 20
 switchport nonegotiate
 spanning-tree portfast
 spanning-tree bpduguard enable
 ! optional: allow only the hub's MAC on this port
 switchport port-security
 switchport port-security maximum 1
 switchport port-security mac-address sticky
 switchport port-security violation restrict
end`,
    note:
      'The hub sends untagged frames; the switch puts them in VLAN 20 and tags them toward OPNsense on the Gi1/0/1 trunk. The hub gets a 192.168.20.x address via DHCP.',
  },

  iosVlan20: {
    title: 'VLAN 20 (IoT-GrowTent)',
    lang: 'ios',
    code: `vlan 20
 name IoT-GrowTent
end
!
! Verify
show vlan brief`,
    note:
      'No interface Vlan20 SVI on the switch: OPNsense (192.168.20.1) is the gateway, so IoT traffic must cross the firewall to go anywhere.',
  },

  iosLinkTroubleshoot: {
    title: 'Link down on Gi1/0/4: troubleshooting',
    lang: 'ios',
    code: `! Exec mode (privileged, "SW1#")
show interfaces status
!   look for Gi1/0/4: connected / notconnect / err-disabled / disabled
show interfaces gi1/0/4
!   "line protocol is down (notconnect)", speed/duplex, input errors, CRC
show interfaces gi1/0/4 counters errors
show interfaces status err-disabled
show errdisable recovery
show logging | include Gi1/0/4
!   %LINK-3-UPDOWN / %LINEPROTO-5-UPDOWN messages and flap times
show power inline gi1/0/4
!
! Neighbors: Cisco gear speaks CDP; the Orbi most likely does not.
show cdp neighbors
! LLDP is off by default on IOS XE; enable it first (global config):
!   lldp run
show lldp neighbors
!
! Cable test (TDR), supported on the 3650's copper ports.
! It interrupts the link for a few seconds while it runs.
test cable-diagnostics tdr interface gi1/0/4
show cable-diagnostics tdr interface gi1/0/4
!   per pair: Normal / Open / Short, with approximate distance to the fault
!
! Bounce the port (also clears err-disabled once the cause is fixed)
configure terminal
 interface gi1/0/4
  shutdown
  no shutdown
 end`,
    note:
      'Work up from layer 1: if TDR shows an Open pair or the port stays notconnect with a known-good cable, check that the cable is in the Orbi\'s Internet (WAN) port and the Orbi is powered and booted.',
  },

  // ---------------------------------------------------------------- Orbi
  orbiApMode: {
    title: 'Orbi: AP mode (how this Orbi is set up)',
    lang: 'text',
    code: `1. On a device connected to the Orbi, browse to http://orbilogin.com
   (or the Orbi's IP) and log in with the admin password.
2. Advanced ▸ Advanced Setup ▸ Router / AP Mode
3. Select "AP Mode".
4. IP address: "Get dynamically from existing router" (simplest), or
   "Enable fixed IP settings": 192.168.10.20 / 255.255.255.0, gateway and DNS
   192.168.10.1.
5. Apply. The Orbi reboots; satellites re-sync on their own.
6. In OPNsense, reserve 192.168.10.20 for the Orbi's MAC (static DHCP mapping on
   LAN) so its address never changes.

What changes:
  - The Orbi stops running DHCP, NAT and its firewall; it becomes a bridge
    between WiFi and the wired LAN.
  - WiFi clients get 192.168.10.x addresses from OPNsense and sit on the same
    LAN as the PC (192.168.10.125).
  - One NAT (OPNsense) instead of two; OPNsense sees and filters every client.
  - Manage it afterwards at http://192.168.10.20 (orbilogin.com may still resolve
    while connected to Orbi WiFi).`,
    note:
      'The cable on switch Gi1/0/4 goes into the Orbi router\'s Internet port, which on many Orbi models is the yellow one. That may be why the cable is yellow, but cable colour has no technical meaning.',
  },

  orbiRouterMode: {
    title: 'Orbi: router mode (factory default, not used here)',
    lang: 'text',
    code: `In router mode the Orbi acts as a second home router:
  WAN side : 192.168.10.20, a client on the OPNsense LAN (via switch Gi1/0/4)
  LAN side : its own DHCP server, gateway 192.168.1.1, clients in 192.168.1.0/24
  NAT      : rewrites 192.168.1.x -> 192.168.10.20 before forwarding upstream

Path of a laptop's packet to the internet:
  laptop 192.168.1.23 --NAT #1 (Orbi)--> 192.168.10.20 --NAT #2 (OPNsense)--> 203.0.113.45

Why 192.168.1.0/24: it is the Orbi's factory LAN, and it does not collide with
the 192.168.10.0/24 address on its WAN side.

Side effects of double NAT:
  - WiFi clients cannot be reached from the wired LAN (the PC cannot see the
    laptop) and discovery (mDNS, casting, printers) does not cross the Orbi.
  - Port forwards and UPnP have to be done twice, and OPNsense sees every
    WiFi client as the single address 192.168.10.20.
  - Some games and VoIP report "strict NAT".`,
    note: 'This is why this Orbi runs in AP mode: OPNsense stays the only router.',
  },
};
