# Keys Example

This example exists primarily to test the following documentation:

* [SSH Keys](https://docs.devwithlando.io/config/ssh.html)

See the [Landofiles](https://docs.devwithlando.io/config/lando.html) in this directory for the exact magicks.

## Start up tests

```bash
# Should start successfully
lando poweroff
lando start
lando rebuild -y
```

## Verification commands

Run the following commands to verify things work as expected

```bash
# Should have our keys
lando exec cli -u root -- cat /etc/ssh/ssh_config | grep "/lando_keys/badbadkey"
lando exec cli2 -u root -- cat /etc/ssh/ssh_config | grep "/lando_keys/ppkey"
lando exec cli2 -u root -- cat /etc/ssh/ssh_config | grep "/lando_keys/key with space"
lando exec thesekeys -u root -- cat /etc/ssh/ssh_config | grep "/lando_keys/mykey3"

# Should have the LANDO_LOAD_KEYS envvar set correctly by default
lando exec cli -- env | grep LANDO_LOAD_KEYS | grep true
lando exec l337-cli -- env | grep LANDO_LOAD_KEYS | grep true

# Should not load user keys if keys is set to false in a Landofile
cp -f .lando.local.yml.nokeys .lando.local.yml
lando rebuild -y
lando exec cli -- env | grep LANDO_LOAD_KEYS | grep false
lando exec cli -- cat /etc/ssh/ssh_config | grep "/user/.ssh" || echo "$?" | grep 1

# Should load only user keys specified by user in a Landofile
cp -f .lando.local.yml.thesekeys .lando.local.yml
lando rebuild -y
lando exec thesekeys -- env | grep LANDO_LOAD_KEYS | grep "mykey mykey2"
lando exec thesekeys -- cat /etc/ssh/ssh_config | grep "/lando_keys/mykey"
lando exec thesekeys -- cat /etc/ssh/ssh_config | grep "/lando_keys/mykey2"
lando exec thesekeys -- cat /etc/ssh/ssh_config | grep "/lando_keys/mykey3" || echo "$?" | grep 1

# Should keep host key checking and use the known_hosts of the host if nativeSsh is set
cp -f .lando.local.yml.native .lando.local.yml
lando rebuild -y
lando exec cli -- env | grep LANDO_NATIVE_SSH | grep true
lando exec cli -- cat /etc/ssh/ssh_config | grep StrictHostKeyChecking || echo "$?" | grep 1
lando exec cli -- ssh -G example.com | grep "stricthostkeychecking ask"
lando exec thesekeys -- test -f /var/www/.ssh/mykey
lando exec thesekeys -- test ! -L /var/www/.ssh/mykey
lando exec thesekeys -u root -- test -f /root/.ssh/mykey
lando exec thesekeys -- test ! -e /var/www/.ssh/mykey3
lando exec nokeys -- cat /var/www/.ssh/config | grep "Han Solo"

# Should only remove what nativeSsh copied on the next start
lando exec cli -u root -- sh -c 'touch /var/www/.ssh/stale /var/www/.ssh/mine && echo stale >> /var/www/.ssh/.lando-native-ssh'
lando restart
lando exec cli -- test ! -e /var/www/.ssh/stale
lando exec cli -- test -e /var/www/.ssh/mine
```

## Destroy tests

```bash
# Remove generated test keys and files
rm -f .lando.local.yml
lando exec cli -u root -- rm -f /lando/keys/badbadkey
lando exec cli -u root -- rm -f /lando/keys/badbadkey.pub

# Should destroy successfully
lando destroy -y
lando poweroff
```
