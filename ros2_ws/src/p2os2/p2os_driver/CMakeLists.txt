cmake_minimum_required(VERSION 3.10)
project(p2os_driver)
find_package(ament_cmake REQUIRED)
find_package(p2os_msgs REQUIRED)
find_package(nav_msgs REQUIRED)
find_package(rclcpp REQUIRED)
find_package(geometry_msgs REQUIRED)
find_package(sensor_msgs REQUIRED)
find_package(tf2 REQUIRED)
find_package(tf2_ros REQUIRED)
find_package(tf2_geometry_msgs REQUIRED)
find_package(std_msgs REQUIRED)
find_package(kdl_parser REQUIRED)

if(NOT CMAKE_CXX_STANDARD)
  set(CMAKE_CXX_STANDARD 20)
  set(CMAKE_CXX_STANDARD_REQUIRED ON)
endif()

if(CMAKE_COMPILER_IS_GNUCXX OR CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  add_compile_options(-Wall -Wextra)
endif()

## Specify additional locations of header files
include_directories(include
)

## Declare a cpp executable
add_executable(p2os_driver
  src/p2osnode.cpp
  src/p2os.cpp
  src/kinecalc.cpp
  src/packet.cpp
  src/robot_params.cpp
  src/sip.cpp
  src/p2os_ptz.cpp
)

# ROS 2 Lyrical removed ament_target_dependencies(); use imported CMake targets.
target_link_libraries(p2os_driver
  rclcpp::rclcpp
  p2os_msgs::p2os_msgs
  tf2::tf2
  tf2_ros::tf2_ros
  tf2_geometry_msgs::tf2_geometry_msgs
  geometry_msgs::geometry_msgs
  nav_msgs::nav_msgs
  sensor_msgs::sensor_msgs
  std_msgs::std_msgs
)

ament_export_include_directories(include)
ament_export_dependencies(p2os_msgs nav_msgs rclcpp geometry_msgs sensor_msgs tf2 tf2_ros tf2_geometry_msgs std_msgs kdl_parser)

## Mark executables and/or libraries for installation
install(TARGETS p2os_driver
  RUNTIME DESTINATION lib/${PROJECT_NAME}
)

ament_package()
